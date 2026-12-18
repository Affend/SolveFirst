"""The file formats an upload may have, the upload limits, and PowerPoint to PDF conversion.

A deck is always stored and processed as a PDF: the slide images, the page text and the file
that Gemini reads all come from a PDF. A PDF upload is used as it is. A PPTX or PPT upload goes
to Gotenberg (LibreOffice behind an HTTP API, see compose.dev.yml), and the PDF that Gotenberg
returns is stored in its place. Without GOTENBERG_URL, the server accepts PDF only.

The limits are the same for every format:
- MAX_UPLOAD_MB: the uploaded file, and also the PDF made from a PowerPoint file, because
  Gemini reads that PDF.
- MAX_PAGES: the pages of a PDF, or the slides of a PowerPoint file (one slide = one page).
"""

import io
import logging
import zipfile
from dataclasses import dataclass
from functools import cache

import urllib3

from app.config import settings

logger = logging.getLogger("solvefirst.slides")

# The formats, by file extension, in the order the web app shows them.
PDF = "pdf"
POWERPOINT_FORMATS = ("pptx", "ppt")

MIME_TYPES = {
    "pdf": "application/pdf",
    "pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "ppt": "application/vnd.ms-powerpoint",
}

# A PPTX is a ZIP file. A PPT, and a PPTX with a password, is an OLE2 (Compound File) file.
ZIP_MAGIC = b"PK\x03\x04"
OLE2_MAGIC = bytes.fromhex("D0CF11E0A1B11AE1")

# Gotenberg downsamples the slide images to this resolution, so the PDF stays small.
IMAGE_DPI = 150


@dataclass(frozen=True)
class UploadLimits:
    formats: tuple[str, ...]  # the extensions this server accepts, without the dot
    max_upload_mb: int
    max_pages: int


def upload_limits() -> UploadLimits:
    """The formats and limits of this server, for the upload check and GET /upload-limits."""
    formats = (PDF, *POWERPOINT_FORMATS) if settings.gotenberg_url else (PDF,)
    return UploadLimits(formats=formats, max_upload_mb=settings.max_upload_mb, max_pages=settings.max_pages)


def file_format(filename: str) -> str | None:
    """The format of a file from its extension: "pdf", "pptx" or "ppt". None for other files."""
    extension = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    return extension if extension in MIME_TYPES else None


class ConversionError(Exception):
    """A PowerPoint file was refused or could not be converted. status_code is the HTTP answer."""

    def __init__(self, status_code: int, message: str):
        super().__init__(message)
        self.status_code = status_code
        self.message = message


def check_powerpoint(data: bytes, file_type: str) -> None:
    """Refuse a file whose content does not match its PPTX or PPT extension, before it is sent
    to the converter."""
    not_powerpoint = ConversionError(415, f"This file isn't a real {file_type.upper()} file.")
    if file_type == "pptx":
        if data.startswith(OLE2_MAGIC):
            # PowerPoint wraps a PPTX that has a password in an OLE2 file.
            raise ConversionError(400, "This PPTX file is password-protected. Remove the password, then upload it again.")
        if not data.startswith(ZIP_MAGIC):
            raise not_powerpoint
        try:
            # Reads only the list of names at the end of the ZIP, not the content.
            names = zipfile.ZipFile(io.BytesIO(data)).namelist()
        except zipfile.BadZipFile:
            raise not_powerpoint
        if "ppt/presentation.xml" not in names:
            raise not_powerpoint
    elif not data.startswith(OLE2_MAGIC):
        raise not_powerpoint


@cache
def _http() -> urllib3.PoolManager:
    # No retries: a conversion can take a minute, and a busy converter answers 429 at once.
    return urllib3.PoolManager(retries=False)


def convert_to_pdf(data: bytes, file_type: str) -> bytes:
    """Convert a PPTX or PPT file to PDF with Gotenberg. Raises ConversionError."""
    if not settings.gotenberg_url:
        raise ConversionError(415, "This server accepts PDF only. Export your slides as a PDF, then upload it.")
    check_powerpoint(data, file_type)

    max_bytes = settings.max_upload_mb * 1024 * 1024
    try:
        response = _http().request(
            "POST",
            f"{settings.gotenberg_url}/forms/libreoffice/convert",
            # A fixed file name: Gotenberg reads the format from the extension, and the user's
            # file name never reaches the converter.
            fields={
                "files": (f"slides.{file_type}", data, MIME_TYPES[file_type]),
                "nativeReduceImageResolution": "true",
                "nativeMaxImageResolution": str(IMAGE_DPI),
            },
            headers=urllib3.make_headers(basic_auth=settings.gotenberg_basic_auth)
            if settings.gotenberg_basic_auth
            else None,
            timeout=urllib3.Timeout(connect=5, read=settings.conversion_timeout_seconds),
            preload_content=False,
        )
        try:
            pdf_bytes = response.read(max_bytes + 1)  # one byte more than allowed shows "too big"
        finally:
            response.release_conn()
    except urllib3.exceptions.HTTPError as error:
        # Log only the error type: messages contain the converter's address.
        logger.error("Gotenberg request failed (%s).", type(error).__name__)
        raise ConversionError(
            503, "The PowerPoint converter is unreachable. Try again later, or upload the slides as a PDF."
        )

    if response.status == 401:  # basic auth is on, and the credentials are missing or wrong
        logger.error("Gotenberg refused the credentials. Check GOTENBERG_USERNAME and GOTENBERG_PASSWORD.")
        raise ConversionError(502, "The PowerPoint conversion failed. Try again, or upload the slides as a PDF.")
    if response.status == 413:  # Gotenberg's --api-body-limit is lower than MAX_UPLOAD_MB
        logger.error("Gotenberg refused the file as too large. Raise its --api-body-limit.")
        raise ConversionError(413, "This file is too large for the PowerPoint converter. Upload the slides as a PDF.")
    if response.status == 429:
        raise ConversionError(503, "The PowerPoint converter is busy. Try again in a minute.")
    if response.status == 503:  # Gotenberg answers 503 when a conversion runs past its API_TIMEOUT
        raise ConversionError(
            504, "The conversion took too long. Upload a smaller deck, or export the slides as a PDF."
        )
    if response.status in (400, 422):
        raise ConversionError(
            400, f"This {file_type.upper()} file could not be converted (damaged or password-protected)."
        )
    if response.status != 200:
        logger.error("Gotenberg answered %s.", response.status)
        raise ConversionError(502, "The PowerPoint conversion failed. Try again, or upload the slides as a PDF.")
    if len(pdf_bytes) > max_bytes:
        raise ConversionError(
            413, f"The PDF made from this file is larger than {settings.max_upload_mb} MB. "
            "Use fewer or smaller images, or split the deck."
        )
    if not pdf_bytes.startswith(b"%PDF-"):
        logger.error("Gotenberg answered 200 without a PDF.")
        raise ConversionError(502, "The PowerPoint conversion failed. Try again, or upload the slides as a PDF.")
    return pdf_bytes
