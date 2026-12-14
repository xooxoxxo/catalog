export const faqs = [
  {
    q: "Is Catalog free?",
    a: "Yes. Catalog is open source under the MIT license.",
  },
  {
    q: "Which Macs does Catalog support?",
    a: "Catalog runs on Apple Silicon and Intel Macs. To build it from source, install stable Rust, Node.js 24 and the Xcode Command Line Tools.",
  },
  {
    q: "Where does Catalog look for tools?",
    a: "Catalog checks Homebrew, Cargo, npm, pipx, uv, Go and Bun. It also checks for apps from the Mac App Store.",
  },
  {
    q: "What data leaves my Mac?",
    a: "Catalog stores your inventory and notes locally. Update checks may contact package registries. Security checks send package names and versions to OSV or NVD. GitHub features contact GitHub. Describe sends tool names, sources and versions to your chosen model.",
  },
  {
    q: "Can I use Catalog without AI?",
    a: "Yes. You can write notes, add tags and run checks without a model. For suggested descriptions, configure Claude Code, Codex, Ollama or a custom command.",
  },
  {
    q: "How does the security scan work?",
    a: "Catalog checks supported npm, Bun, Cargo, pipx and uv packages against OSV when it knows the installed version. The Homebrew check requires an NVD API key. Review possible matches against the advisory before acting.",
  },
  {
    q: "Does Catalog need my GitHub password?",
    a: "No. You sign in on GitHub and enter the code shown in Catalog. Catalog saves the access token in macOS Keychain.",
  },
  {
    q: "Can I share a theme?",
    a: "Yes. Export it as a .ctlgtheme file. Double-click the file on another Mac with Catalog installed to import it.",
  },
];
