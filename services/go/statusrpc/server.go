package statusrpc

import (
	"context"

	"google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"

	statusv1 "contractgenerate/services/gen/statusv1"
)

type Server struct {
	statusv1.UnimplementedStatusServiceServer
}

func (Server) GetStatus(context.Context, *statusv1.GetStatusRequest) (*statusv1.GetStatusResponse, error) {
	service, err := ServiceName()
	if err != nil {
		return nil, status.Error(codes.FailedPrecondition, "unavailable")
	}
	return &statusv1.GetStatusResponse{
		Service: service,
		Version: "v1",
	}, nil
}

func Register(server grpc.ServiceRegistrar) {
	statusv1.RegisterStatusServiceServer(server, Server{})
}
