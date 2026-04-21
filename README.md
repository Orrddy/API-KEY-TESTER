# 🚀 Smart API Key Tester

**Smart API Key Tester** is a professional, full-stack application designed to validate and diagnose API keys across 20+ AI and SaaS providers. Featuring a sleek, responsive UI and a robust Express backend, it supports single validation, batch processing, and live diagnostic monitoring.

[**🌐 View Live Demo**](https://orrddy.vercel.app)

---

## ✨ Features

### 🖥️ Unified Responsive UI
- **PC Mode**: A dual-panel dashboard featuring a persistent history sidebar and real-time diagnostic logs.
- **Mobile Mode**: A streamlined vertical experience with bottom-navigation, optimized for on-the-go testing.
- **Glassmorphism Design**: Modern aesthetics with vibrant gradients, dark mode support, and smooth transitions.

### 🧪 Advanced Testing Capabilities
- **Multi-Provider Support**: Built-in logic for OpenAI, Anthropic, Google Gemini, Stripe, GitHub, Twilio, and more.
- **Single Test Mode**: Quickly verify a single key with provider auto-detection.
- **Batch Processing**: Queue up to 10 keys simultaneously for high-throughput validation.
- **Live Diagnostics**: Watch as the engine pulses through verification steps: endpoint reachability, authentication headers, and response structure analysis.

### 🛡️ Enterprise-Grade Backend
- **Confidence Scoring**: Not just "success" or "failure"—get a 0-100% confidence score based on response classification.
- **SSRF Protection**: Hardened security preventing server-side request forgery.
- **Performance Caching**: Result caching for rapid repeated checks.
- **Plugin System**: Easily extensible for custom internal APIs.

---

## 🛠️ Tech Stack

- **Frontend**: Vanilla Javascript, Tailwind CSS (Responsive Design).
- **Backend**: Node.js, Express.
- **Deployment**: Optimized for **Vercel** via Serverless Functions.

---

## 🚀 Getting Started

### 1. Installation
```bash
git clone https://github.com/Orrddy/API-KEY-TESTER.git
cd API-KEY-TESTER
npm install
```

### 2. Run Locally
```bash
npm start
```
The application will be available at `http://localhost:3000`.

### 3. CLI Mode
Prefer the terminal? Run the CLI tool:
```bash
node cli.js --key sk-... --url https://api.openai.com
```

---

## 📦 Project Structure

- `public/index.html`: The core responsive UI.
- `src/app.js`: Main Express application logic.
- `api/index.js`: Vercel-ready serverless entry point.
- `config/providers.json`: Registry of supported API providers.
- `tests/`: Comprehensive unit test suite (26 cases).

---

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

---

*Built with ❤️ for the AI Developer Community.*
