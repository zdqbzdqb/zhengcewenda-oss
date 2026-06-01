# Public Data Notice

This repository intentionally ships code, schema, migrations, and documentation only.

It does not include:

- Production or customer data.
- Full database dumps.
- Local upload directories.
- Bundled regulation corpora.
- Credentials, tokens, private deployment files, or hard-coded third-party API keys.

To run the policy QA workflow, import your own public or licensed policy/regulation documents through the knowledge-base interface. Before distributing a derived dataset, confirm that you have the right to publish those documents and that they do not contain private or confidential information.

The source private repository previously contained local integration scripts for Feishu and external APIs. Those scripts are excluded from this OSS distribution because they are not needed to run the policy QA system and may contain deployment-specific credentials.
