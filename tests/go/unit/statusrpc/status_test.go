package statustest

import (
	"context"
	"net"
	"strings"
	"testing"

	statusv1 "contractgenerate/services/gen/statusv1"
	"contractgenerate/services/statusrpc"

	"google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/credentials/insecure"
	"google.golang.org/grpc/status"
	"google.golang.org/grpc/test/bufconn"
)

func dial(t *testing.T) statusv1.StatusServiceClient {
	t.Helper()
	listener := bufconn.Listen(1024 * 1024)
	server := grpc.NewServer()
	statusrpc.Register(server)
	go func() {
		_ = server.Serve(listener)
	}()
	t.Cleanup(server.Stop)

	conn, err := grpc.NewClient(
		"passthrough:///bufnet",
		grpc.WithContextDialer(func(context.Context, string) (net.Conn, error) {
			return listener.Dial()
		}),
		grpc.WithTransportCredentials(insecure.NewCredentials()),
	)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = conn.Close() })
	return statusv1.NewStatusServiceClient(conn)
}

func TestGetStatus(t *testing.T) {
	t.Setenv("PROJECT_SLUG", "")
	response, err := dial(t).GetStatus(context.Background(), &statusv1.GetStatusRequest{})
	if err != nil {
		t.Fatal(err)
	}
	if response.GetService() != "contractgenerate" || response.GetVersion() != "v1" {
		t.Fatalf("unexpected status: %s %s", response.GetService(), response.GetVersion())
	}
}

func TestGetStatusCustomSlug(t *testing.T) {
	t.Setenv("PROJECT_SLUG", "status-app")
	response, err := dial(t).GetStatus(context.Background(), &statusv1.GetStatusRequest{})
	if err != nil {
		t.Fatal(err)
	}
	if response.GetService() != "status-app" || response.GetVersion() != "v1" {
		t.Fatalf("unexpected status: %s %s", response.GetService(), response.GetVersion())
	}
}

func TestGetStatusIllegalSlug(t *testing.T) {
	t.Setenv("PROJECT_SLUG", "Bad Slug")
	response, err := dial(t).GetStatus(context.Background(), &statusv1.GetStatusRequest{})
	if response != nil {
		t.Fatalf("expected nil response")
	}
	got, ok := status.FromError(err)
	if !ok || got.Code() != codes.FailedPrecondition || got.Message() != "unavailable" {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestProjectSlug(t *testing.T) {
	longOk := strings.Repeat("a", statusrpc.ProjectSlugMax)
	cases := []struct {
		value string
		want  string
		ok    bool
	}{
		{value: "", want: statusrpc.DefaultProjectSlug, ok: true},
		{value: statusrpc.DefaultProjectSlug, want: statusrpc.DefaultProjectSlug, ok: true},
		{value: "status-app", want: "status-app", ok: true},
		{value: "a-b", want: "a-b", ok: true},
		{value: longOk, want: longOk, ok: true},
		{value: " ", ok: false},
		{value: "Status", ok: false},
		{value: "status app", ok: false},
		{value: "status/app", ok: false},
		{value: "-status", ok: false},
		{value: "status-", ok: false},
		{value: "status--app", ok: false},
		{value: strings.Repeat("a", statusrpc.ProjectSlugMax+1), ok: false},
	}
	for _, tc := range cases {
		got, err := statusrpc.ProjectSlug(tc.value)
		if tc.ok {
			if err != nil || got != tc.want {
				t.Fatalf("ProjectSlug(%q) = %q, %v", tc.value, got, err)
			}
			continue
		}
		if err == nil || err.Error() != "unavailable" || got != "" {
			t.Fatalf("ProjectSlug(%q) = %q, %v", tc.value, got, err)
		}
	}
}
