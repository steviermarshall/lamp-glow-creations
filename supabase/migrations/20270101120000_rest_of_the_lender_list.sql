-- The rest of Lamp's lender list, from Stevie's "Lamp Lenders List" sheet (Lenders and Programs tabs,
-- as they stood on 2027-01-01). Data only: no table or function changes. Same shape and the same
-- rules as 20261217120000_mint_cityview_river_funders.sql:
--
--   * every lender is added with auto-send off;
--   * a lender is ACTIVE only when the agreement is signed by both sides and its guidelines and
--     submission address are on file. That is WG Financing alone. The other twelve are added
--     INACTIVE, so they show on Staff > Funders under "Show inactive" with their contact and where
--     setup stands, and are never matched or sent to until an admin switches them on;
--   * a lender named like one of these that already exists (for example one typed in on the Funders
--     page) is left exactly as it is. Running this again is safe.
--
-- Already on the page, so not here: Velocity, Mint, Cityview, River Advance, 501 Advance.
-- Not added: Rainbow Advance (same group as WG Financing, in its notes) and the five on the sheet
-- Lamp has not applied to (Bitty Advance, LoanBud, Biz2Credit, Figure, Fora Financial).
--
-- Run once in Lovable: Cloud > Database > Manage > SQL editor.

insert into public.funders (
  name, type, active, auto_send,
  paper_grades, min_amount, max_amount,
  min_monthly_deposits, min_months_in_business, min_credit_score,
  max_positions, max_negative_days, min_ownership_pct,
  industries_excluded, states_excluded,
  contact_name, contact_email, contact_phone, submission_email, cc_emails, portal_url,
  commission_points, notes
)
select
  'WG Financing', 'direct', true, false,
  array['B', 'C', 'D', 'F'], 5000, 500000,
  25000, 6, null,
  null, null, null,
  array['religious', 'church', 'collection'], array['CA'],
  'Marina Tasic (ISO Relations)', 'marina@wgfinancinginc.com', '628-239-5473', 'subs@wgfinancinginc.com', array['subs@mcagrid.net'], null,
  null, 'Same group as MCA Grid and Rainbow Advance (Cy Eskenazi, 305-467-2123). ISO registration signed by all parties on PandaDoc 2026-12-21; driver''s licence and voided check sent 2026-12-22. Guidelines from the WGF Funding Guidelines 2026 PDF: $25k+ monthly revenue, 6+ months in business, $5k to $500k, no position limit, B to F paper, defaults OK with or without satisfied judgments. California not taken. Case by case (not blocked): auto dealerships, energy, oil and gas, law firms, staffing. Always copy subs@mcagrid.net. Stips: bank login, proof of ownership, merchant interview, funding call. Not stated: FICO, NSF or negative day limits, statements needed, commission.'
where not exists (select 1 from public.funders where name ilike '%wg financ%' or name ilike '%wgf%');

insert into public.funders (
  name, type, active, auto_send,
  paper_grades, min_amount, max_amount,
  min_monthly_deposits, min_months_in_business, min_credit_score,
  max_positions, max_negative_days, min_ownership_pct,
  industries_excluded, states_excluded,
  contact_name, contact_email, contact_phone, submission_email, cc_emails, portal_url,
  commission_points, notes
)
select
  'Merchant Marketplace', 'direct', false, false,
  '{}'::text[], 10000, null,
  10000, 12, 520,
  6, 5, null,
  array['collection', 'law firm', 'attorney', 'financial', 'transportation', 'trucking', 'accounting'], '{}'::text[],
  'Paul Boxer (account executive)', 'paul@merchantmarketplace.com', '516-805-9209', 'deals@merchantmarketplace.com', '{}'::text[], 'https://iso.merchantmarketplace.com',
  null, 'Inactive until the signed ISO agreement and the KYC step are confirmed (asked for 2026-12-15, no confirmation seen). The figures here are the loosest tier; there are three. 1st position: 2 years, 680+ FICO (700+ with no MCA history), $75k+ a month, $5k average daily balance, 2 NSF and 2 negative days, 6 to 12 months. 2nd to 6th: 1 year, 520+ FICO, $20k+ a month, 5 NSF and 5 negative days, 4 to 8 months. $10k to $20k high risk tier: 1 year, 550+ FICO, $10k+ a month, 50 to 84 days. Needs 4 months of statements and an application signed in the last 30 days. Home based general contractors not taken. Files can also go through their ISO portal. Main line 888-271-1420.'
where not exists (select 1 from public.funders where name ilike '%merchant marketplace%');

insert into public.funders (
  name, type, active, auto_send,
  paper_grades, min_amount, max_amount,
  min_monthly_deposits, min_months_in_business, min_credit_score,
  max_positions, max_negative_days, min_ownership_pct,
  industries_excluded, states_excluded,
  contact_name, contact_email, contact_phone, submission_email, cc_emails, portal_url,
  commission_points, notes
)
select
  'Biz Capital Miami', 'direct', false, false,
  '{}'::text[], null, 250000,
  6000, null, null,
  null, 10, null,
  array['trucking', 'construction'], array['TX'],
  'Claudia', 'iso@bizcapitalmiami.com', '645-241-1251 (WhatsApp)', null, '{}'::text[], null,
  17, 'Inactive: agreement sent 2026-11-10, not signed as far as mail shows. They say to send files to underwriting@loan23.com, which is a different domain from their own, so no submission address is set here until Claudia confirms it. Box from their guidelines PDF: $6k+ monthly revenue, no FICO minimum, up to 10 negative days and 16 low balance days, 5 or more open positions OK, up to 3 new positions in the last 30 days, defaults older than 90 days OK. Up to $250k and 140% of monthly revenue, up to 40 weeks. File rules: new email with the business name as the subject, clear PDFs, one bank account per offer, include month to date.'
where not exists (select 1 from public.funders where name ilike '%biz capital%');

insert into public.funders (
  name, type, active, auto_send,
  paper_grades, min_amount, max_amount,
  min_monthly_deposits, min_months_in_business, min_credit_score,
  max_positions, max_negative_days, min_ownership_pct,
  industries_excluded, states_excluded,
  contact_name, contact_email, contact_phone, submission_email, cc_emails, portal_url,
  commission_points, notes
)
select
  'Express Equities', 'direct', false, false,
  array['A', 'B', 'C'], 10000, 5000000,
  100000, 6, null,
  null, null, 51,
  '{}'::text[], '{}'::text[],
  'Ethan Katz (Director of ISO Relations)', 'ethan@expressequities.com', '305-986-3225', 'ethan@expressequities.com', '{}'::text[], null,
  null, 'Inactive: outreach only, no ISO agreement yet. Box from their poster (2026-12-01): $100k+ monthly revenue, 6+ months in business, no FICO minimum, max 5 NSF days a month, 51%+ ownership, 1st position and up, up to 52 weeks, all 50 states, every industry considered, MCA judgments case by case. Commission and buy rate not stated.'
where not exists (select 1 from public.funders where name ilike '%express equit%');

insert into public.funders (
  name, type, active, auto_send,
  paper_grades, min_amount, max_amount,
  min_monthly_deposits, min_months_in_business, min_credit_score,
  max_positions, max_negative_days, min_ownership_pct,
  industries_excluded, states_excluded,
  contact_name, contact_email, contact_phone, submission_email, cc_emails, portal_url,
  commission_points, notes
)
select
  'The Fundworks', 'direct', false, false,
  '{}'::text[], null, null,
  null, null, null,
  null, null, null,
  '{}'::text[], '{}'::text[],
  'Bob Monach (ISO desk)', 'isos@thefundworks.com', null, null, '{}'::text[], null,
  null, 'Inactive: partner application and ISO marketing agreement signed by all signees 2026-12-18, but no submission address or guidelines yet. ISO interview with Tess Dreyer (tdreyer@thefundworks.com) booked for Mon 2027-01-04, 12:00 PM ET; ask for both on the call.'
where not exists (select 1 from public.funders where name ilike '%fundworks%');

insert into public.funders (
  name, type, active, auto_send,
  paper_grades, min_amount, max_amount,
  min_monthly_deposits, min_months_in_business, min_credit_score,
  max_positions, max_negative_days, min_ownership_pct,
  industries_excluded, states_excluded,
  contact_name, contact_email, contact_phone, submission_email, cc_emails, portal_url,
  commission_points, notes
)
select
  'Funding Metrics (Lendini and Quick Fix Capital)', 'direct', false, false,
  '{}'::text[], null, null,
  null, null, null,
  null, null, null,
  '{}'::text[], '{}'::text[],
  'Carly Padilla (Executive Assistant)', 'carly.padilla@fundingmetrics.com', '267-569-7035', null, '{}'::text[], null,
  null, 'Inactive: agreement and W-9 signed 2026-12-18 and setup documents sent 2026-12-21; waiting on their recorded video call and the setup-complete email. They do not process files sent before an ISO Manager confirms setup. No submission address or guidelines yet. Contracts come from contracts@fundingmetrics.com.'
where not exists (select 1 from public.funders where name ilike '%funding metrics%' or name ilike '%lendini%' or name ilike '%quick fix%');

insert into public.funders (
  name, type, active, auto_send,
  paper_grades, min_amount, max_amount,
  min_monthly_deposits, min_months_in_business, min_credit_score,
  max_positions, max_negative_days, min_ownership_pct,
  industries_excluded, states_excluded,
  contact_name, contact_email, contact_phone, submission_email, cc_emails, portal_url,
  commission_points, notes
)
select
  'VOX Funding', 'direct', false, false,
  '{}'::text[], null, null,
  null, null, null,
  null, null, null,
  '{}'::text[], '{}'::text[],
  'William Dorsey (ISO programs)', 'wdorsey@voxfunding.com', '929-362-5301', null, '{}'::text[], null,
  null, 'Inactive: Stevie reports the Partner Agreement signed 2026-12-21; no completed notice seen in mail. No guidelines or submission address yet.'
where not exists (select 1 from public.funders where name ilike '%vox fund%');

insert into public.funders (
  name, type, active, auto_send,
  paper_grades, min_amount, max_amount,
  min_monthly_deposits, min_months_in_business, min_credit_score,
  max_positions, max_negative_days, min_ownership_pct,
  industries_excluded, states_excluded,
  contact_name, contact_email, contact_phone, submission_email, cc_emails, portal_url,
  commission_points, notes
)
select
  'Spartan Capital', 'direct', false, false,
  '{}'::text[], null, null,
  null, null, null,
  null, null, null,
  '{}'::text[], '{}'::text[],
  'Ashly DeGaetano (Account Manager)', 'adegaetano@spartancapitalgroup.com', '305-978-7113', null, '{}'::text[], null,
  null, 'Inactive: onboarding in progress. Stevie sent lead sources and references 2026-12-21; waiting on Spartan. No agreement, guidelines or submission address yet. Main line 855-532-1969.'
where not exists (select 1 from public.funders where name ilike '%spartan%');

insert into public.funders (
  name, type, active, auto_send,
  paper_grades, min_amount, max_amount,
  min_monthly_deposits, min_months_in_business, min_credit_score,
  max_positions, max_negative_days, min_ownership_pct,
  industries_excluded, states_excluded,
  contact_name, contact_email, contact_phone, submission_email, cc_emails, portal_url,
  commission_points, notes
)
select
  'Wayflyer', 'direct', false, false,
  '{}'::text[], null, null,
  null, null, null,
  null, null, null,
  '{}'::text[], '{}'::text[],
  'Jodie Jarosik (Lead, US Broker Partnerships)', 'jodie.jarosik@wayflyer.com', null, null, '{}'::text[], null,
  null, 'Inactive: intro call booked for Mon 2027-01-04, 11:10 AM ET. No agreement, guidelines or submission address yet.'
where not exists (select 1 from public.funders where name ilike '%wayflyer%');

insert into public.funders (
  name, type, active, auto_send,
  paper_grades, min_amount, max_amount,
  min_monthly_deposits, min_months_in_business, min_credit_score,
  max_positions, max_negative_days, min_ownership_pct,
  industries_excluded, states_excluded,
  contact_name, contact_email, contact_phone, submission_email, cc_emails, portal_url,
  commission_points, notes
)
select
  'Avanza Capital', 'direct', false, false,
  '{}'::text[], null, null,
  null, null, null,
  null, null, null,
  '{}'::text[], '{}'::text[],
  null, null, null, null, '{}'::text[], null,
  null, 'Inactive: ISO partner form sent on avanzacapitalllc.com 2026-12-18. No reply yet.'
where not exists (select 1 from public.funders where name ilike '%avanza%');

insert into public.funders (
  name, type, active, auto_send,
  paper_grades, min_amount, max_amount,
  min_monthly_deposits, min_months_in_business, min_credit_score,
  max_positions, max_negative_days, min_ownership_pct,
  industries_excluded, states_excluded,
  contact_name, contact_email, contact_phone, submission_email, cc_emails, portal_url,
  commission_points, notes
)
select
  'Capybara', 'direct', false, false,
  '{}'::text[], null, null,
  null, null, null,
  null, null, null,
  '{}'::text[], '{}'::text[],
  null, 'isorelations@capybarausa.com', null, null, '{}'::text[], null,
  null, 'Inactive: ISO request emailed 2026-12-18. No reply yet.'
where not exists (select 1 from public.funders where name ilike '%capybara%');

insert into public.funders (
  name, type, active, auto_send,
  paper_grades, min_amount, max_amount,
  min_monthly_deposits, min_months_in_business, min_credit_score,
  max_positions, max_negative_days, min_ownership_pct,
  industries_excluded, states_excluded,
  contact_name, contact_email, contact_phone, submission_email, cc_emails, portal_url,
  commission_points, notes
)
select
  'Kapitus', 'direct', false, false,
  '{}'::text[], null, null,
  null, null, null,
  null, null, null,
  '{}'::text[], '{}'::text[],
  null, null, null, null, '{}'::text[], null,
  null, 'Inactive: referral partner form sent 2026-12-18. No reply yet; Stevie said to hold off.'
where not exists (select 1 from public.funders where name ilike '%kapitus%');

insert into public.funders (
  name, type, active, auto_send,
  paper_grades, min_amount, max_amount,
  min_monthly_deposits, min_months_in_business, min_credit_score,
  max_positions, max_negative_days, min_ownership_pct,
  industries_excluded, states_excluded,
  contact_name, contact_email, contact_phone, submission_email, cc_emails, portal_url,
  commission_points, notes
)
select
  'OnDeck', 'direct', false, false,
  '{}'::text[], null, null,
  null, null, null,
  null, null, null,
  '{}'::text[], '{}'::text[],
  null, null, null, null, '{}'::text[], null,
  null, 'Inactive: partner request sent 2026-12-18. No reply yet. Their partner page lists 2+ years in business and $1M+ a month in volume for ISO partners.'
where not exists (select 1 from public.funders where name ilike '%ondeck%' or name ilike '%on deck%');
