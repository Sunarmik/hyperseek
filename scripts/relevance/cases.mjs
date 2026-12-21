// File IDs resolve to repository-relative paths. Line numbers refer to the frozen source snapshots.
// Each task lists direct (3), supporting (2), context (1), hard negative (0), then legacy target if different.
const oidc = "services/src/main/java/org/keycloak/protocol/oidc/";
const meteor = "apps/meteor/";
const mb = "frontend/src/metabase/";
export const suites = {
  keycloak: {
    files: {
      logout: [oidc+"endpoints/LogoutEndpoint.java",154,"OIDC logout handler calls backchannelLogout at 452"],
      manager: ["services/src/main/java/org/keycloak/services/managers/AuthenticationManager.java",291,"session teardown"],
      logoutTest: ["testsuite/integration-arquillian/tests/base/src/test/java/org/keycloak/testsuite/oauth/BackchannelLogoutTest.java",142,"backchannel test"],
      refresh: [oidc+"TokenManager.java",459,"validateTokenReuseForRefresh"],
      grant: [oidc+"grants/RefreshTokenGrantType.java",79,"calls refreshAccessToken"],
      suppress: ["services/src/main/java/org/keycloak/services/clientpolicy/executor/SuppressRefreshTokenRotationExecutor.java",33,"policy exception"],
      policy: ["server-spi-private/src/main/java/org/keycloak/policy/DefaultPasswordPolicyManagerProvider.java",40,"iterates policies"],
      api: ["server-spi-private/src/main/java/org/keycloak/policy/PasswordPolicyManagerProvider.java",27,"contract"],
      policyTest: ["tests/base/src/test/java/org/keycloak/tests/policy/PasswordPolicyTest.java",71,"length tests"],
    },
    dev: [
      ["user session logout","logout","manager","logoutTest","suppress"],
      ["refresh token rotation","refresh","grant","suppress","logoutTest"],
      ["password policy","policy","api","policyTest","suppress"],
      ["how does a user log out and end their session","logout","manager","logoutTest","grant"],
      ["log out","logout","manager","logoutTest","grant"],
      ["sign out","logout","manager","logoutTest","grant"],
    ],
    holdout: [
      ["how can users end their sessions","logout","manager","logoutTest","grant"],
      ["where is refresh token reuse validated","refresh","grant","suppress","manager"],
      ["password policy length tests","policyTest","policy","api","suppress"],
      ["LogoutEndpoint","logout","manager","logoutTest","grant"],
    ],
  },
  posthog: {
    files: {
      flags: ["posthog/models/feature_flag.py",325,"FeatureFlagMatcher.get_match"],
      decide: ["posthog/api/decide.py",150,"calls get_active_feature_flags"],
      flagTest: ["posthog/test/test_feature_flag.py",448,"TestFeatureFlagMatcher"],
      related: ["frontend/src/scenes/persons/relatedFeatureFlagsLogic.ts",6,"frontend flags logic"],
      runner: ["plugin-server/src/worker/ingestion/event-pipeline/runner.ts",92,"runEventPipeline"],
      runnerTest: ["plugin-server/tests/worker/ingestion/event-pipeline/runner.test.ts",31,"test runner subclass"],
    },
    dev: [
      ["feature flag evaluation","flags","decide","flagTest","related"],
      ["event ingestion pipeline","runner",null,"runnerTest","related"],
    ],
    holdout: [
      ["how do we evaluate feature flags","flags","decide","flagTest","related"],
      ["EventPipelineRunner","runner",null,"runnerTest","related"],
      ["feature flag matcher tests","flagTest","flags","decide","related"],
      ["where is the matching variant selected","flags","decide","flagTest","related"],
    ],
  },
  "Rocket.Chat": {
    files: {
      presence: ["ee/packages/presence/src/Presence.ts",297,"setStatus"],
      method: [meteor+"server/methods/userPresence.ts",24,"delegates to Presence.setStatus"],
      presenceTest: ["ee/packages/presence/src/Presence.spec.ts",42,"Presence tests"],
      remove: [meteor+"app/lib/server/functions/deleteMessage.ts",69,"removes persisted message"],
      service: [meteor+"server/services/messages/service.ts",146,"delegates to deleteMessage"],
      modal: [meteor+"client/views/room/modals/DeleteMessageConfirmModal/DeleteMessageConfirmModal.tsx",34,"client action"],
      login: [meteor+"app/2fa/server/loginHandler.ts",17,"registers totp handler"],
      code: [meteor+"app/2fa/server/code/index.ts",167,"checkCodeForUser"],
      settings: [meteor+"client/views/account/security/AccountSecurityPage.tsx",94,"account UI"],
    },
    dev: [
      ["user presence status","presence","method","presenceTest","settings","method"],
      ["delete message","remove","service","modal","settings","service"],
      ["two factor authentication","login","code","settings","modal"],
    ],
    holdout: [
      ["how are messages deleted","remove","service","modal","settings"],
      ["deleteMessage","remove","service","modal","settings"],
      ["user presence tests","presenceTest","presence","method","settings"],
      ["where is a two factor code checked","code","login","settings","modal"],
    ],
  },
  metabase: {
    files: {
      password: [mb+"utils/password.ts",24,"generatePassword"],
      tests: [mb+"utils/password.unit.spec.ts",5,"generatePassword tests"],
      reset: [mb+"admin/people/containers/UserPasswordResetModal.tsx",64,"password reset caller"],
      download: [mb+"utils/download.ts",1,"downloadObjectAsJson"],
      diagnostic: [mb+"common/components/ErrorPages/ErrorDiagnosticModal.tsx",82,"diagnostic export caller"],
    },
    dev: [],
    holdout: [
      ["generate a password","password","reset","tests","diagnostic"],
      ["downloadObjectAsJson","download","diagnostic",null,"password"],
      ["password generation tests","tests","password","reset","diagnostic"],
      ["how do we download an object as json","download","diagnostic",null,"password"],
    ],
  },
};
