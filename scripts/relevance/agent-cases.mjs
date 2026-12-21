// Freeze questions and acceptable paths/answers before running agents.
// The four codenames are fictional. The facts come from the named snapshots.
// [repo, alias, selector, file, starting line, question, answer pattern]
export const cases = [
  ["keycloak","Birch Lantern","UsernamePasswordForm","services/src/main/java/org/keycloak/authentication/authenticators/browser/UsernamePasswordForm.java",54,
   "For Birch Lantern, which method on the context is called when the form is cancelled?", "cancelLogin"],
  ["posthog","Violet Mile","Annotation","posthog/models/annotation.py",7,
   "In Violet Mile, what is the character limit for the content field?", "\\b400\\b"],
  ["Rocket.Chat","Silver Harbor","archiveRoom","apps/meteor/app/lib/server/functions/archiveRoom.ts",8,
   "What is the exact callback event emitted after Silver Harbor completes?", "afterRoomArchived"],
  ["metabase","Orchid Bridge","Set up email","docs/configuring-metabase/email.md",64,
   "Which protocol must an administrator configure for self-hosted Orchid Bridge delivery?", "\\bSMTP\\b"],
  ["keycloak","OTP credential","OTPCredentialProvider","services/src/main/java/org/keycloak/credential/OTPCredentialProvider.java",84,
   "In OTP credential validation, what boolean does the provider return for an absent challenge response?", "\\bfalse\\b"],
  ["posthog","organization feature","Organization","posthog/models/organization.py",186,
   "Which collection is checked for membership when determining organization feature availability?", "available_features"],
  ["Rocket.Chat","pin message","pinMessage","apps/meteor/app/message-pin/server/pinMessage.ts",47,
   "Which exact settings key can disable the option to pin a message?", "Message_AllowPinning"],
  ["metabase","caching query results","Caching query results","docs/configuring-metabase/caching.md",16,
   "In the duration example for caching query results, how long do the results remain valid?", "(one|1|an) hour|60 minutes"],
];
