apps/extension → Chrome extension
apps/api → Go backend
packages/* → shared contracts and logic
docs → architecture, flows, API notes

👉 We use Zod only where data comes from outside (untrusted)
👉 We use TypeScript interfaces for internal (trusted) code