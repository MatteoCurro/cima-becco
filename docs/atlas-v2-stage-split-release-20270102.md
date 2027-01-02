# Atlas publisher: split stage release

The uncompressed Pages archive passed the original 1,000,000,000-byte budget: 961,095,680 bytes, a measured reduction of 41,840,640 bytes from the previous candidate. No published paths or content were removed.

The previous stage invocation was stopped by the Edge CPU limit before registering a stage. The approved queue remains intact. PR #558 separates immutable raw archive verification, server-derived compact proof, and atomic locked finalization; the existing fingerprint and identity/rights/geometry checks remain mandatory. Deno, Node and PostgreSQL contract checks passed. The matching Edge worker version 31 was deployed and its ten source files verified before this release marker.

Resume the normal approved CMS release, retaining the exact archive SHA, existing URLs, credits, and live verification before activation.
