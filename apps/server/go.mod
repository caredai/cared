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
	github.com/google/uuid v1.6.0 // indirect
	google.golang.org/genproto/googleapis/api v0.0.0-20261202194610-22e8acf14972 // indirect
	google.golang.org/genproto/googleapis/rpc v0.0.0-20261123191846-1e707ab9fbc2 // indirect
)

replace (
	github.com/caredai/cared/libs/auth => ../../libs/auth
	github.com/caredai/cared/libs/authz => ../../libs/authz
	github.com/caredai/cared/libs/core => ../../libs/core
	github.com/caredai/cared/libs/proto => ../../libs/proto
	github.com/caredai/cared/libs/store => ../../libs/store
)
