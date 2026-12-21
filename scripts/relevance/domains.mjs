// Synthetic configuration except for Keycloak logout. Never write into the source repositories.
export const domains = {
  keycloak: {
    user_session_logout: {business_terms:["log out","sign out","end session","logout user"],team_jargon:["rp-initiated logout","backchannel logout"],code_anchors:["LogoutEndpoint","backchannelLogout"]},
    token_refresh: {business_terms:["refresh token rotation","refresh token reuse"],code_anchors:["validateTokenReuse"]},
    credential_policy: {business_terms:["password policy"],code_anchors:["DefaultPasswordPolicyManagerProvider"]},
  },
  posthog: {
    flags: {business_terms:["feature flag evaluation","evaluate feature flag"],code_anchors:["FeatureFlagMatcher"]},
    ingestion: {business_terms:["event ingestion pipeline"],code_anchors:["EventPipelineRunner"]},
  },
  "Rocket.Chat": {
    availability: {business_terms:["user presence status"],code_anchors:["Presence"]},
    removal: {business_terms:["delete message"],code_anchors:["deleteMessage"]},
    authentication: {business_terms:["two factor authentication"],code_anchors:["loginHandler","checkCodeForUser"]},
  },
  metabase: {
    credentials: {business_terms:["generate password","password generation"],code_anchors:["generatePassword"]},
    export_data: {business_terms:["download object as json"],code_anchors:["downloadObjectAsJson"]},
  },
};
