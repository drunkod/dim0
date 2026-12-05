# Wave74 release plan

Start at local 19ee7c2b. Preserve a472015f, b4713143, b5910696 and all remote heads. Candidate includes Wave73 service plus test-only native journey. Run one fresh complete registered test:integration on the pinned candidate, full clean frontend typecheck and one native Helium build/journey using the new package script. Record actual exits and candidate tree hash. Prior 302/302 belongs to Wave72 only. No full release claim without hosted checks, independent reader and live provider prerequisites.

Delivery: #216 -> #217 -> #218, with the three migration expectations independently publishable from b5910696. No merge or push under this relay. Read-only GitHub status and local blob comparison only. Keep #129 configured providers unavailable until authorized configuration exists.
