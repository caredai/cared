module github.com/caredai/cared/apps/server

go 1.27.2

require (
	connectrpc.com/connect/v2 v2.0.2
	connectrpc.com/vanguard v0.6.0
	github.com/caredai/cared/libs/auth v0.0.0
	github.com/caredai/cared/libs/authz v0.0.0
	github.com/caredai/cared/libs/core v0.0.0
	github.com/caredai/cared/libs/proto v0.0.0
	github.com/caredai/cared/libs/store v0.0.0
	google.golang.org/protobuf v1.36.12
)

require (
	buf.build/gen/go/bufbuild/protovalidate/protocolbuffers/go v1.36.12-20261204210525-474a40234d2e.2 // indirect
	github.com/authzed/authzed-go v1.11.0 // indirect
	github.com/cenkalti/backoff/v4 v4.3.0 // indirect
	github.com/envoyproxy/protoc-gen-validate v1.3.3 // indirect
	github.com/google/uuid v1.6.0 // indirect
	github.com/grpc-ecosystem/grpc-gateway/v2 v2.29.0 // indirect
	github.com/jackc/pgpassfile v1.0.0 // indirect
	github.com/jackc/pgservicefile v0.0.0-20240606120523-5a60cdf6a761 // indirect
	github.com/jackc/pgx/v5 v5.13.0 // indirect
	github.com/jackc/puddle/v2 v2.2.3 // indirect
	github.com/jzelinskie/stringz v0.0.3 // indirect
	github.com/planetscale/vtprotobuf v0.6.1-0.20240319094008-0393e58bdf10 // indirect
	golang.org/x/net v0.59.0 // indirect
	golang.org/x/sync v0.23.0 // indirect
	golang.org/x/sys v0.48.0 // indirect
	golang.org/x/text v0.42.0 // indirect
	google.golang.org/genproto/googleapis/api v0.0.0-20261202194610-22e8acf14972 // indirect
	google.golang.org/genproto/googleapis/rpc v0.0.0-20261123191846-1e707ab9fbc2 // indirect
	google.golang.org/grpc v1.84.0 // indirect
)

replace (
	github.com/caredai/cared/libs/auth => ../../libs/auth
	github.com/caredai/cared/libs/authz => ../../libs/authz
	github.com/caredai/cared/libs/core => ../../libs/core
	github.com/caredai/cared/libs/proto => ../../libs/proto
	github.com/caredai/cared/libs/store => ../../libs/store
)
