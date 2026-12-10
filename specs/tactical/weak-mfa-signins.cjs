// Mirrors /tactical/weak-mfa-signins (Tactical/WeakMfaSignIns.razor, FR-5.11): per-sign-in authentication methods (SignInLogs.AuthenticationMethods,
// comma-joined) classified Weak (sms/voice/phone/text) > Phishing-Resistant (fido2/windows hello/certificate/passkey) > Other.
const UID = "sg-tactical-weak-mfa-signins";
const any = (tokens) => "(" + tokens.map((t) => `instr(lower(AuthenticationMethods), '${t}') > 0`).join(" OR ") + ")";
const WEAK = any(["sms", "voice", "phone", "text"]);
const PR = any(["fido2", "windows hello", "certificate", "passkey"]);
const CAPTURED = "COALESCE(trim(AuthenticationMethods), '') <> ''";
const CLASS = `CASE WHEN NOT ${CAPTURED} THEN 'Other' WHEN ${WEAK} THEN 'Weak' WHEN ${PR} THEN 'Phishing-Resistant' ELSE 'Other' END`;
// Individual methods (SplitMethods: split on ',', trim, drop empties).
const SPLIT = `json_each('["' || replace(replace(replace(AuthenticationMethods, '\\', '\\\\'), '"', '\\"'), ',', '","') || '"]') j`;

module.exports = {
  route: "/tactical/weak-mfa-signins",
  uid: UID,
  title: "Weak MFA Sign-ins",
  desc: "Sign-ins satisfied by phishable, phone-based MFA (SMS, voice, text) — vulnerable to SIM-swap and real-time phishing. Move these users to phishing-resistant methods (FIDO2, Windows Hello, passkey, certificate).",
  note: "time picker = sign-in window (default 7 days). Coverage caveat: the AuthenticationMethods column is only filled by sign-in syncs after the FR-5.11 enrichment — in the current snapshot every row is 'method not captured', so the weak/phishing-resistant panels are empty for all clients",
  time: { from: "now-7d", to: "now" },
  vars: [{ name: "class", label: "Class", type: "custom", query: "All,Weak,Phishing-Resistant,Other,method not captured",
    options: ["All", "Weak", "Phishing-Resistant", "Other", "method not captured"].map((v, i) => ({ text: v, value: v, selected: i === 0 })), current: { text: "All", value: "All" }, hide: 0 }],
  panels: (L) => {
    const { C } = L;
    const X = require("./_shared-b/common.cjs")(L);
    const S = X.SIGNINS;
    const go = (cls) => X.go(UID, { class: cls });
    return [
      L.row("Coverage"),
      L.stat("Sign-ins without a captured method", `SELECT COUNT(*) AS value FROM ${S} AND NOT ${CAPTURED}`, { w: 12, h: 3, steps: [[null, C.green], [1, C.orange]], drill: go("method not captured"),
        desc: "Rows synced before the FR-5.11 enrichment have no authentication method ('method not captured'). Re-run a Sign-In sync to populate methods for new sign-ins." }),
      L.stat("of sign-ins in the window", `SELECT COUNT(*) AS value FROM ${S}`, { w: 12, h: 3, color: C.grey, drill: go("All") }),
      L.row("Weak MFA"),
      L.stat("Sign-ins via Weak MFA", `SELECT COUNT(*) AS value FROM ${S} AND ${CAPTURED} AND ${WEAK}`, { w: 6, steps: [[null, C.green], [1, "#F57C00"]], drill: go("Weak"), desc: "SMS / voice / phone" }),
      L.stat("Distinct Users (weak MFA)", `SELECT COUNT(DISTINCT lower(COALESCE(UserPrincipalName, UserDisplayName, '(unknown)'))) AS value FROM ${S} AND ${CAPTURED} AND ${WEAK}`,
        { w: 6, steps: [[null, C.green], [1, "#F57C00"]], drill: go("Weak"), desc: "Move to phishing-resistant" }),
      L.stat("Phishing-Resistant", `SELECT 100.0 * SUM(CASE WHEN NOT ${WEAK} AND ${PR} THEN 1 ELSE 0 END) / NULLIF(COUNT(*), 0) AS value FROM ${S} AND ${CAPTURED}`,
        { w: 6, unit: "percent", decimals: 1, color: "#00BCD4", noValue: "0.0%", drill: go("Phishing-Resistant"), desc: "of captured sign-ins" }),
      L.stat("Distinct Weak Methods", `SELECT COUNT(DISTINCT lower(trim(j.value))) AS value
          FROM (SELECT AuthenticationMethods FROM ${S} AND ${CAPTURED} AND ${WEAK}) s, ${SPLIT.replace("AuthenticationMethods", "s.AuthenticationMethods")}
          WHERE trim(j.value) <> '' AND (instr(lower(j.value), 'sms') > 0 OR instr(lower(j.value), 'voice') > 0 OR instr(lower(j.value), 'phone') > 0 OR instr(lower(j.value), 'text') > 0)`,
        { w: 6, color: "#00BCD4", drill: go("Weak"), desc: "Phone-based methods seen" }),
      L.row("Methods"),
      L.bargauge("Authentication Methods (by sign-ins)", `SELECT trim(j.value) AS "Method", COUNT(*) AS "Sign-ins"
          FROM (SELECT AuthenticationMethods FROM ${S} AND ${CAPTURED}) s, ${SPLIT.replace("AuthenticationMethods", "s.AuthenticationMethods")}
          WHERE trim(j.value) <> '' GROUP BY lower(trim(j.value)) ORDER BY 2 DESC`,
        { w: 24, h: 8, color: C.teal, drill: go("All"), desc: "Distribution of individual methods across captured sign-ins (a sign-in with several methods counts once per method)." }),
      L.row("Sign-in detail (Class = $class)"),
      L.table("Sign-in Detail (newest 1,000)", `SELECT COALESCE(UserPrincipalName, UserDisplayName, '(unknown)') AS "User",
          CASE WHEN ${CAPTURED} THEN AuthenticationMethods ELSE 'method not captured' END AS "Method(s)", ${CLASS} AS "Class",
          COALESCE(AppDisplayName, '') AS "App", COALESCE(IpAddress, '') AS "IP",
          CASE WHEN COALESCE(StatusErrorCode, 0) = 0 THEN 'Success' ELSE 'Failure (' || StatusErrorCode || ')' END AS "Status", ${X.dt("CreatedDateTime")} AS "Timestamp"
        FROM ${S} AND (\${class:sqlstring} = 'All' OR (\${class:sqlstring} = 'method not captured' AND NOT ${CAPTURED})
          OR (\${class:sqlstring} <> 'method not captured' AND ${CLASS} = \${class:sqlstring} AND (${CAPTURED} OR \${class:sqlstring} = 'Other')))
        ORDER BY CreatedDateTime DESC LIMIT 1000`,
        { w: 24, h: 16, noValue: "No sign-ins to display.",
          cols: { User: { width: 280, ...X.userLink() }, "Method(s)": { width: 220 }, Class: { width: 150, badge: { Weak: "#F57C00", "Phishing-Resistant": C.green, Other: C.grey } },
            Status: { width: 130 } } })
    ];
  }
};
