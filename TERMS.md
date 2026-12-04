# NekoChat Terms of Use & Third-Party Services Disclaimer

_Last updated: 2026-12-05_

By using **NekoChat**, you agree to the terms below.

---

## 1. Software Provided "As-Is" (Active Development)
NekoChat is a free, open-source, local-first Bring-Your-Own-Key (BYOK) roleplay client currently in active development. The software is provided **"as is"**, without warranties of any kind regarding uptime, uninterrupted availability, or fitness for a particular purpose.

---

## 2. Third-Party Services Disclaimer
NekoChat acts solely as a local client application on your device. **NekoChat has no affiliation with, ownership over, or control of any third-party AI providers or character card platforms**, and disclaims all responsibility for their availability, uptime, pricing, moderation, or data handling:

- **BYOK AI Providers (Google Gemini, OpenRouter, OpenAI, Custom / Local Endpoints):**
  You supply your own API keys and endpoints. You are solely responsible for your API keys, any usage fees or billing incurred, and complying with the Terms of Service and Acceptable Use Policies of your chosen provider(s).
- **External Character Catalogs (Chub.ai, Datacat / JanitorAI, & User Imports):**
  NekoChat does not host, own, curate, or endorse character cards fetched from external community catalogs or imported via `.json` / `.png` files. All external cards and metadata are provided directly by third-party platforms under their own terms and moderation policies.
- **AI-Generated Outputs:**
  All chat responses are generated dynamically by the third-party model you configure. Outputs are purely fictional, are not reviewed or endorsed by NekoChat, and should not be treated as factual, medical, legal, or real-world advice.

---

## 3. Minor Safety Policy (Best-Effort Safeguards)
NekoChat strictly prohibits the creation, generation, solicitation, import, storage, or distribution of sexual or sexually suggestive content involving anyone under the age of 18, including fictional characters who are explicitly or implicitly portrayed as minors.

This prohibition applies regardless of whether the content is fictional, AI-generated, user-created, or imported from external character catalogs.

NekoChat includes local, best-effort safeguards designed to detect and restrict interactions involving minors in sexual or sexually suggestive contexts. These safeguards are intended to reduce the risk of harmful outputs but cannot guarantee detection or prevention in every situation, particularly when users deliberately attempt to bypass them or use third-party models with different safety behaviors.

Users must not attempt to circumvent these safeguards or use NekoChat to facilitate prohibited content.

Ordinary, non-sexual interactions involving minor characters in appropriate fictional contexts are not prohibited by this policy.

---

## 4. Local Storage, Network Activity & Privacy
NekoChat is designed as a **local-first application**. Chats, personas, lorebooks, themes, and API keys are stored locally on your device (`SQLite`, `SecureStore`, and local app storage). NekoChat does not operate a centralized chat server or require a NekoChat account.

- **External Services & User-Configured Endpoints:** Certain features communicate with external services at your direction:
  - *AI Chat & Image Generation:* API requests, prompts, and any attached reference images are sent directly to the AI provider, router, or image endpoint you configure.
  - *Character Discovery & Themes:* Character discovery retrieves cards and metadata from third-party catalogs (such as Chub.ai and Datacat), and Theme Store imports fetch packs from the URLs you choose.
  - *Exports & Update Checks:* Exported backups/cards are transferred only to the destination you select, and optional update checks query GitHub Releases.
- **Crash Reports:** Crash reports are submitted solely through a user-initiated GitHub Issue workflow. Reports do not intentionally include device names, though diagnostic logs may contain technical information and should be reviewed by you before submission.
- **Text-to-Speech (TTS):** Built-in TTS uses your device's available operating-system speech engine. Any network activity during speech synthesis depends on your selected OS engine and its configuration.
- **API Key Handling:** NekoChat does not intentionally log or transmit API keys outside the endpoints you configure. API key storage, processing, and logging on third-party provider or router infrastructure are governed by their respective security and privacy policies.
