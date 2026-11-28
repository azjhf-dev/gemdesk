# Risks

- Terms of service: automating a consumer app through an extension may violate Google's terms. Account restrictions are possible. Use a throwaway account first.
- Quotas: pacing and concurrency are config settings, defaults are low. The code stops on challenges or rate-limit pages.
- Fragility: Gemini.app UI changes will break selectors. They live in one file.
- Data: prompts go to Google. Do not send secrets. Tools exposed back to Gemini over Tailscale give it real access to your machine, so scope them tightly.
- The bridge binds to loopback only and needs the token in ~/.gemdesk/bridge.token.
