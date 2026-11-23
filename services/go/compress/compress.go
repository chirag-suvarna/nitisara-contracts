package compress

import (
	"bytes"
	"compress/gzip"
	"compress/zlib"
	"fmt"
	"io"

	"github.com/andybalholm/brotli"
)

type Codec string

const (
	Gzip   Codec = "gzip"
	Brotli Codec = "brotli"
	Zlib   Codec = "zlib"
)

func Normalize(name string) (Codec, error) {
	switch name {
	case "gzip":
		return Gzip, nil
	case "br", "brotli":
		return Brotli, nil
	case "zlib", "deflate":
		return Zlib, nil
	default:
		return "", fmt.Errorf("unknown codec %q", name)
	}
}

func Encode(codec Codec, src []byte) ([]byte, error) {
	var buf bytes.Buffer
	var writer io.WriteCloser
	switch codec {
	case Gzip:
		writer = gzip.NewWriter(&buf)
	case Brotli:
		writer = brotli.NewWriter(&buf)
	case Zlib:
		var err error
		writer, err = zlib.NewWriterLevel(&buf, zlib.DefaultCompression)
		if err != nil {
			return nil, err
		}
	default:
		return nil, fmt.Errorf("unknown codec %q", codec)
	}
	if _, err := writer.Write(src); err != nil {
		_ = writer.Close()
		return nil, err
	}
	if err := writer.Close(); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

func Decode(codec Codec, src []byte) ([]byte, error) {
	var reader io.Reader
	switch codec {
	case Gzip:
		decoded, err := gzip.NewReader(bytes.NewReader(src))
		if err != nil {
			return nil, err
		}
		defer decoded.Close()
		reader = decoded
	case Brotli:
		reader = brotli.NewReader(bytes.NewReader(src))
	case Zlib:
		decoded, err := zlib.NewReader(bytes.NewReader(src))
		if err != nil {
			return nil, err
		}
		defer decoded.Close()
		reader = decoded
	default:
		return nil, fmt.Errorf("unknown codec %q", codec)
	}
	return io.ReadAll(reader)
}
