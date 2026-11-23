package main

import (
	"fmt"
	"net"
	"os"

	"google.golang.org/grpc"

	"contractgenerate/services/statusrpc"
)

func main() {
	addr := os.Getenv("GRPC_ADDR")
	if addr == "" {
		addr = "127.0.0.1:50051"
	}
	listener, err := net.Listen("tcp", addr)
	if err != nil {
		fmt.Fprintln(os.Stderr, "listen failed")
		os.Exit(1)
	}
	server := grpc.NewServer()
	statusrpc.Register(server)
	if err := server.Serve(listener); err != nil {
		fmt.Fprintln(os.Stderr, "serve failed")
		os.Exit(1)
	}
}
