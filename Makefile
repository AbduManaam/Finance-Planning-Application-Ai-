# PayPlan monorepo tasks. Android: cd android && ./gradlew check (needs the Android SDK).
.PHONY: check engine-test backend-test lint vuln web mobile tokens tokens-check up down engine-aar

GOLANGCI := golangci-lint run --config ../.golangci.yml ./...

check: tokens-check engine-test backend-test lint web mobile

engine-test:
	cd engine && go vet ./... && go test -race ./...

backend-test:
	cd backend && go vet ./... && go test -race ./...

lint:
	cd engine && $(GOLANGCI)
	cd backend && $(GOLANGCI)
	cd admin-web && npm run lint

vuln:
	cd engine && go run golang.org/x/vuln/cmd/govulncheck@latest ./...
	cd backend && go run golang.org/x/vuln/cmd/govulncheck@latest ./...

web:
	cd admin-web && npm ci && npm run typecheck && npm run lint && npm test && npm run build

mobile:  # React Native app (JS checks; Android build needs the SDK and `make engine-aar`)
	cd mobile && npm ci && npm run typecheck && npm run lint && npm run format:check && npm test

engine-aar:  # needs ANDROID_NDK_HOME; installs into android/.engine-repo
	cd engine && go install tool && gomobile init
	engine/scripts/build-android-aar.sh

tokens:
	node design/generate.mjs

tokens-check:
	node design/generate.mjs --check

up:
	docker compose up -d

down:
	docker compose down
