# Account access and onboarding

**Multi-hospital revision** · See [hospital registration, isolation, audit and Windows setup](HOSPITALS.md). The earlier single-hospital setup applies to the legacy workspace. New owners use verified hospital registration.

## Where to start

All eleven roles use [Sign in](http://localhost:3000/login) with the email or phone and password on their account. A signed-in user's stored role determines access. The patient portal, clinical workbench, specialist service tabs and management workspace retain their existing redirects.

| Task | Route and steps |
|---|---|
| Register a patient | Open [Patient registration](http://localhost:3000/register) or select Patient Sign Up. Request an email or SMS code, supply the code and patient details, then choose and confirm a password. The API creates the patient, account, MRN and QR reference together. An email registration also needs a phone for the patient profile. |
| Add an employee | The existing owner switches to Management and opens [Employee accounts](http://localhost:3000/dashboard/accounts). Choose the role and department, enter the employee's full name and contact details, then select Send invitation. |
| Register as a doctor or staff member | Follow the private link or paste it into [Accept invitation](http://localhost:3000/accept-invitation). Enter qualifications and a password. Doctors also supply medical registration number and specialty. Doctors, nurses, radiologists, lab technicians and pharmacists attach one PDF up to 1 MiB. |
| Approve or reject | The owner verifies identity, role, department and credentials before approving a pending application. Approval creates the account and employee record. Doctors also receive a linked doctor profile that starts unavailable. Use Manage to review consultation fees, availability and role permissions. Cancel or reject incorrect applications before issuing another invitation. |
| Resend an invitation | In Employee accounts, select Resend invitation. Each link is valid for 48 hours. Reissuing invalidates the previous link. There is a one-minute cooldown. |
| Manage access | Search the staff directory, choose Manage, and edit profile, department, eligible staff role, allowed role permissions and activation. Permissions are limited to the assigned role's existing grants. A doctor profile cannot be converted to or from a general staff record by this editor. Changes end existing sessions. |
| Recover access | Open [Forgot password](http://localhost:3000/forgot-password). Use the verified contact chosen during registration, the invited staff email, or the recorded email or phone for legacy accounts. An existing code can be used at [Reset password](http://localhost:3000/reset-password). |
| Change password | Go to Settings → Account & password or [Account settings](http://localhost:3000/account). Enter the current password and confirm the new one. Sign in again after saving. |

## Deployment

Preserve the existing environment and database. Run `npm.cmd run db:generate` with the API stopped and `npm.cmd --workspace=@niramaya/api run prisma:deploy` against the intended database. Do not run a development reset or demo seed on an existing installation.

- Set a private random `JWT_ACCESS_SECRET` of at least 32 characters and preferably a distinct random `AUTH_CODE_SECRET`. The code secret falls back to the JWT secret when omitted. Keep secrets in the API environment only.
- A completely new installation can set a private random `HOSPITAL_SETUP_SECRET` of at least 32 characters and open [Initial owner setup](http://localhost:3000/setup). Remove the secret after setup. If any owner already exists, including an inactive owner, setup cannot create another. Never run the demo seed as an installation step for a real hospital.
- Set `CORS_ORIGIN` and `WEB_ORIGIN` to the trusted frontend origin. Set `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_WS_URL` before the web build. Use HTTPS and same-site frontend and API origins in production. Browser refresh cookies are HTTP-only, SameSite Strict, restricted to the auth path, and marked Secure in production. Access tokens stay in memory for 15 minutes. Browser sessions use a session cookie by default, or a 30-day rotating cookie with Remember me. Non-browser clients retain the explicit refresh-token API.
- For [Resend email](https://resend.com/docs/api-reference/emails/send-email) configure `RESEND_API_KEY` and `AUTH_FROM_EMAIL`. For [Twilio messaging](https://www.twilio.com/docs/messaging/api/message-resource) configure `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_FROM`. Ten-digit SMS destinations default to India. Use international format for other countries. Restart the API after changing these settings.
- Without a provider the corresponding code request returns HTTP 503. With a configured channel, the public response is intentionally generic. Provider failure invalidates the code and records a delivery failure. Provider acceptance does not prove delivery. If invitation delivery fails, only the authenticated owner receives a single-use link for private handoff. Do not publish or log it.
- Verification and recovery codes are eight digits, expire in ten minutes, allow five attempts and have a one-minute resend cooldown. Login failures are throttled per identifier and routes have IP limits. New passwords require 12 characters, uppercase, lowercase and a digit, with a 72-byte bcrypt limit. Public registration must include the requested identifier and code. Requests cannot assign their own role.
- Qualification files are stored in PostgreSQL and downloaded through owner-only audited access. File size and PDF markers are checked. Malware scanning, qualification authenticity checks, external delivery and backup encryption require operational review. No SMS, email or third-party verification is implied by the local tests.

## Regression checks

Run `npm.cmd run typecheck`, `npm.cmd test`, `npm.cmd run build:api`, and `npm.cmd run test:e2e` with the dependencies described in the README. Set `NCH_AUTH_CAPTURE=1` for synthetic screenshots. The runner uses a separate local PostgreSQL cluster and an additional empty database to exercise first-owner setup. A local test inbox captures messages only in test mode with the isolated QA database and runner flags. No credentials or recipients from the hospital database are used for these checks.

[Sign in](screens/access-final/sign-in.jpg) · [Patient verification](screens/access-final/verify.jpg) · [Employee management](screens/access-final/employees.jpg) · [Invitation](screens/access-final/accept.jpg) · [Recovery](screens/access-final/recover.jpg) · [Settings](screens/access-final/settings.jpg)
