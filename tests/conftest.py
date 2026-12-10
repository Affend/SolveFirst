"""Shared test helpers: an in-memory S3 bucket in place of RustFS or AWS S3."""

import io

import pytest
from botocore.exceptions import ClientError

import app.pdf_store as pdf_store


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
