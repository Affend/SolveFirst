"""Shared test helpers: an in-memory S3 bucket in place of RustFS or AWS S3, and an in-memory
SQLite database in place of TiDB."""

import io

import pytest
from botocore.exceptions import ClientError
from sqlalchemy import create_engine
from sqlalchemy.dialects.mysql import MEDIUMBLOB, MEDIUMTEXT
from sqlalchemy.ext.compiler import compiles
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import app.pdf_store as pdf_store
from app.database import Base, get_db


class FakeS3:
    """The few S3 client calls that app/pdf_store.py uses, kept in a dict."""

    def __init__(self):
        self.objects: dict[str, bytes] = {}

    def put_object(self, Bucket, Key, Body, **kwargs):
        self.objects[Key] = bytes(Body)

    def head_object(self, Bucket, Key):
        if Key not in self.objects:
            raise ClientError({"Error": {"Code": "404"}}, "HeadObject")
        return {"ContentLength": len(self.objects[Key])}

    def get_object(self, Bucket, Key):
        if Key not in self.objects:
            raise ClientError({"Error": {"Code": "NoSuchKey"}}, "GetObject")
        return {"Body": io.BytesIO(self.objects[Key])}

    def delete_object(self, Bucket, Key):
        self.objects.pop(Key, None)  # like S3: deleting a missing object is not an error

    def get_paginator(self, name):
        objects = self.objects

        class Paginator:
            def paginate(self, Bucket, Prefix=""):
                keys = [key for key in objects if key.startswith(Prefix)]
                return [{"Contents": [{"Key": key} for key in keys]}] if keys else [{}]

        return Paginator()


@pytest.fixture
def bucket(monkeypatch) -> FakeS3:
    fake = FakeS3()
    monkeypatch.setattr(pdf_store, "s3_client", lambda: fake)
    return fake


# SQLite has no MySQL-only column types: store them as its plain BLOB and TEXT.
@compiles(MEDIUMBLOB, "sqlite")
def _mediumblob_on_sqlite(element, compiler, **kw):
    return "BLOB"


@compiles(MEDIUMTEXT, "sqlite")
def _mediumtext_on_sqlite(element, compiler, **kw):
    return "TEXT"


@pytest.fixture
def engine():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    return engine


@pytest.fixture
def db(engine):
    """A session on the SQLite database, which the API endpoints use too during the test."""
    from app.main import app  # imported here: tests without a database don't load the whole app

    make_session = sessionmaker(engine)

    def session_for_request():
        with make_session() as session:
            yield session

    app.dependency_overrides[get_db] = session_for_request
    with make_session() as session:
        yield session
    app.dependency_overrides.pop(get_db, None)
