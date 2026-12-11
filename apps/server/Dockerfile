FROM golang:1.27.2 AS builder
WORKDIR /src

# Copy only the modules needed to build cared-server.
COPY libs/core ./libs/core
COPY libs/store ./libs/store
COPY libs/auth ./libs/auth
COPY libs/authz ./libs/authz
COPY libs/proto ./libs/proto
COPY apps/server ./apps/server

WORKDIR /src/apps/server
RUN GOWORK=off CGO_ENABLED=0 go build -o /out/cared-server ./cmd/cared-server

FROM alpine:latest
RUN apk add --no-cache ca-certificates
COPY --from=builder /out/cared-server /usr/local/bin/cared-server
EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/cared-server"]
