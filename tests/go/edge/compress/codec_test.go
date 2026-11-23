package codec

import (
	"testing"

	"contractgenerate/services/compress"
)

func TestUnknownCodec(t *testing.T) {
	if _, err := compress.Normalize("snappy"); err == nil {
		t.Fatal("expected unknown codec")
	}
}

func TestDecodeRejectsGarbage(t *testing.T) {
	if _, err := compress.Decode(compress.Gzip, []byte("not-gzip")); err == nil {
		t.Fatal("expected decode error")
	}
	if _, err := compress.Decode(compress.Zlib, []byte("not-zlib")); err == nil {
		t.Fatal("expected zlib decode error")
	}
	if _, err := compress.Decode(compress.Brotli, []byte("not-brotli")); err == nil {
		t.Fatal("expected brotli decode error")
	}
}

func TestUnknownEncodeAndDecode(t *testing.T) {
	codec := compress.Codec("snappy")
	if _, err := compress.Encode(codec, []byte("x")); err == nil {
		t.Fatal("expected encode error")
	}
	if _, err := compress.Decode(codec, []byte("x")); err == nil {
		t.Fatal("expected decode error")
	}
}

func TestEmptyInputRoundTrip(t *testing.T) {
	for _, name := range []string{"gzip", "br", "zlib"} {
		codec, err := compress.Normalize(name)
		if err != nil {
			t.Fatal(err)
		}
		encoded, err := compress.Encode(codec, []byte{})
		if err != nil {
			t.Fatal(err)
		}
		decoded, err := compress.Decode(codec, encoded)
		if err != nil {
			t.Fatal(err)
		}
		if len(decoded) != 0 {
			t.Fatalf("%s decoded empty input as %d bytes", name, len(decoded))
		}
	}
}
