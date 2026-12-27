{
  description = "qasa-home-hunt";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixpkgs-unstable";
    flake-utils.url = "github:numtide/flake-utils";
    claude-code.url = "github:sadjow/claude-code-nix";
  };

  outputs =
    {
      self,
      nixpkgs,
      flake-utils,
      claude-code,
    }:
    flake-utils.lib.eachDefaultSystem (
      system:
      let
        pkgs = import nixpkgs {
          inherit system;
          config.allowUnfree = true;
          overlays = [ claude-code.overlays.default ];
        };
      in
      {
        devShells.default = pkgs.mkShell {
          name = "qasa-home-hunt";

          packages = [
            pkgs.claude-code
            pkgs.nodejs_22 # npx for chrome-devtools-mcp
            pkgs.jq # listings.json manipulation
            pkgs.python3 # tools/*.py (stdlib only)
            pkgs.tzdata
            pkgs.imagemagick # photo contact sheets
            pkgs.qrencode # the page: a landlord's contact as a QR code
            pkgs.dejavu_fonts # labels on contact sheets
          ];

          shellHook = ''
            # keep npm/npx cache inside the project
            export npm_config_cache="$PWD/.direnv/npm-cache"
            export TZDIR="${pkgs.tzdata}/share/zoneinfo"
            export PATH="$PWD/tools:$PATH"
            export SHEET_FONT="${pkgs.dejavu_fonts}/share/fonts/truetype/DejaVuSans.ttf"
            # where the tools and the browser save things
            if [ -x "$PWD/tools/homes" ]; then mkdir -p "$PWD"/data/{raw,photos,sheets,search,messages,inventory,drafts}; fi
            # the web page for looking through the homes: http://127.0.0.1:8420 (stop it with `homes stop`)
            if [ -x "$PWD/tools/homes" ]; then "$PWD/tools/homes" ensure </dev/null >/dev/null 2>&1 || true; fi
          '';
        };
      }
    );
}
