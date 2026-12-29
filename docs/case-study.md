# Vevivo Studio Case Study

**From a website estimate to a client project**

Vevivo Studio gives clients a cost estimate before they write a detailed brief, then gives them a workspace to track the request, send files, and review designs.

[Open the live site](https://vevivo.cc.cd/?lang=en) · [Run a local copy](../README.md#local-demo)

## My Contribution

I defined the requirements for the estimator and client workspace, wrote intake scenarios, and tested the website and Telegram flows. I reproduced a loop when the intake assistant received deadlines like “one month” and checked that the updated flow accepted those answers and showed contact details on submitted briefs.

## From Estimate to Workspace

The screenshots show the local preview with fictional project data.

### 1. Price the Scope

A coffee shop chooses a landing page and adds a contact form. The estimator shows the base price and the cost of the add-on. It carries the selected scope and estimate into the request form.

![Vevivo Studio estimator showing a landing page, the selected contact form add-on, and the price breakdown](images/estimator.jpg)

### 2. Submit and Track the Request

The client adds the coffee shop's requirements and submits the request. Vevivo Studio opens the new record in the client workspace, where the client can see its status and use the same project record for files, discussions, and design review.

![The submitted coffee shop landing page in the Vevivo Studio client workspace](images/client-workspace.jpg)

### 3. Collect a Brief Through Chat

A client can also start with the intake assistant. It asks for missing details, calculates a preliminary estimate, and lets the studio review the resulting brief. The example below was run in the local website preview.

![The intake assistant collecting a menu, contact form, and deadline preference for a coffee shop](images/intake-assistant.jpg)

## Design Decisions

**Calculate prices on the server when saving the request.** The browser provides immediate feedback while a client changes the scope. The Worker recalculates that scope with current pricing at submission time. If a rate has changed, the form displays the revised estimate for the client to review before resubmitting. A submitted estimate stays with its request so the studio can see what the client saw.

**Keep one conversation across the site and Telegram.** The Worker stores the intake thread in D1. A one-time link associates the Telegram conversation with the website account. The same local classifier and pricing rules process messages from both channels. This preserves the brief when the client switches devices or edits the scope.

## Verification

- The [request integration test](../test-upgrade.mjs) covers server-side price checks and the stored estimate.
- The [project workflow test](../test-workflow.mjs) covers design review, file access, and project status.
- The [agent integration test](../test-agents.mjs) starts a brief on the site, continues it through a simulated Telegram conversation, and verifies that the website shows the same history. It also checks that a link works once and that an unrelated client has a separate history.

`npm run build` and `npm test` run locally and in [GitHub Actions](https://github.com/popa-vevivo/Vevivo-Studio/actions/workflows/ci.yml).
