apps/extension → Chrome extension
apps/api → Go backend
packages/* → shared contracts and logic
docs → architecture, flows, API notes

👉 We use Zod only where data comes from outside (untrusted)
👉 We use TypeScript interfaces for internal (trusted) code


The product flow:

user interacts with extension
extension captures data
extension sends payload to API
API returns issue
extension shows result

So before capture logic, you need:

extension app structure
side panel
background behavior
content script setup