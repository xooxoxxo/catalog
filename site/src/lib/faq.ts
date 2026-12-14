export const faqs = [
  {
    q: "Is catalog free?",
    a: "Yes, completely. It's free and open source under the MIT license, so you can read every line, fork it, or build it yourself.",
  },
  {
    q: "What do I need to run it?",
    a: "Build Catalog on an Apple Silicon or Intel Mac with stable Rust, Node.js 24, and the Xcode Command Line Tools.",
  },
  {
    q: "Which package managers does it scan?",
    a: "Homebrew, Cargo, npm, pipx, uv, Go, Bun, and the Mac App Store (mas). Each tool is deduplicated into one searchable list.",
  },
  {
    q: "Does it send my data anywhere?",
    a: "Inventory and notes stay on your Mac. Security checks send package names and versions to OSV or NVD. Update checks may contact package registries. GitHub features contact GitHub. Describe passes names, sources and versions to the provider you choose.",
  },
  {
    q: "Do I need an API key for the AI descriptions?",
    a: "No keys are baked in. You bring your own provider: the claude or codex CLIs, a local ollama model, or any custom command. With ollama it runs fully offline, and prompts are built only from metadata, never by running your binaries.",
  },
  {
    q: "How does the security scan work?",
    a: "OSV checks supported versioned npm, Bun, Cargo, pipx and uv packages. The separate Homebrew check requires an NVD API key. Its matches are estimates.",
  },
  {
    q: "Does the GitHub login need my password?",
    a: "No. It uses GitHub's device-flow OAuth; the token is stored in the macOS Keychain and is never exposed to the web layer.",
  },
  {
    q: "Can I make it look the way I want?",
    a: "Yes. Pick light and dark defaults, edit a full custom theme (colors, font, corner radius), generate a palette from a 'vibe' with AI, and import or export themes as files.",
  },
];
