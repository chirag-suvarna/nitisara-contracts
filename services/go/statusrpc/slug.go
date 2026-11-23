package statusrpc

import (
	"errors"
	"os"
	"regexp"
)

const DefaultProjectSlug = "contractgenerate"
const ProjectSlugMax = 40
const projectSlugEnv = "PROJECT_SLUG"

var errInvalidProjectSlug = errors.New("unavailable")

// Same rule as src/lib/config/slug.ts. Empty means the default. Anything else must already be a slug.
var projectSlugPattern = regexp.MustCompile(`^[a-z0-9]+(?:-[a-z0-9]+)*$`)

func ProjectSlug(value string) (string, error) {
	if value == "" {
		return DefaultProjectSlug, nil
	}
	if len(value) > ProjectSlugMax || !projectSlugPattern.MatchString(value) {
		return "", errInvalidProjectSlug
	}
	return value, nil
}

func ServiceName() (string, error) {
	return ProjectSlug(os.Getenv(projectSlugEnv))
}
