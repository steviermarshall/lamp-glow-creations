# Lamp Engine

A small, plain engine for finding merchant cash advance (MCA) prospects and handing them to Lamp's reps. It reads lists of businesses, keeps each business once, checks whether it fits an MCA, scores it A, B or C, writes a call sheet, and puts the leads into getlamp.app (Engine leads).

It finds leads by itself from free public lists, looks up missing phone numbers in free public directories, and drops any lead without a real person on a real number. Before a rep sees a lead, it checks the National Do Not Call Registry and the state's registration rule.

It uses no AI and no paid services, and needs nothing installed beyond Python 3.9 or newer.

## How it works

1. **Collect.** Each source in config.json is a CSV file or a public open-data dataset. Rows become businesses with a name, phone, person to ask for, email, city, state, industry, start date and monthly revenue, whichever the source has. Every source adds a signal word to what it finds (for example ucc_filing).
2. **Keep each business once.** A business is matched by its cleaned name and state ("Acme Paving, LLC" and "ACME PAVING INC" in New York are one business). A second sighting fills in blanks and adds its signal; it never overwrites what is already kept.
3. **Look up what is missing.** A business with no usable phone or no person's name is looked up by name in free public directories (see "The free look-up").
4. **Check the fit.** A business is tier X (not called) when it is on the do-not-contact list, breaks the number and name rule, is outside Lamp's states or in one Lamp does not call (Texas), is in an excluded industry, is newer than the minimum time in business, makes less than the minimum monthly revenue, or is a UCC lead between its two call windows. A start date or revenue nobody knows never fails a check. The rule that dropped each lead is kept with it.
5. **Last checks.** A lead that fits is held if its state needs a registration first, or if there is no current Do Not Call list for its area code. It is dropped if its number is on the registry. See "Before a rep may call".
6. **Score.** Businesses that fit get points: the signal points in config.json, plus one each for being in business twice the minimum, a known monthly revenue, and an email. The points decide A, B or C. Each lead carries one sentence saying why.
7. **Call sheet.** Today's A and B leads, best first, as a CSV, with who to ask for and the last day to call.
8. **Hand out.** The engine asks getlamp.app which reps can take leads and how many untouched leads each already has, then shares out the best leads first, up to leads_per_rep each. Without --live, Lamp only checks them and saves nothing.

## The number and name rule

A lead needs a phone number and a person's first and last name. It is dropped when:

- it is a government office, such as "Town of ..."
- there is no phone, or no person's name (a company, a job title or "NONE" is not a name)
- the number is toll-free (800, 833, 844, 855, 866, 877, 888)
- the business or the contact looks like a lawyer, a filing service or a funder, going by fixed words such as "law office", "registered agent" or "funding"
- the same number is on more than 3 different businesses, which usually means a filing service's phone
- the number or a word is on Lamp's own blocked lists in config.json

python3 run.py drops counts the leads each rule dropped and writes the full list with the reason, so you can see if a rule is too strict. These are word rules, so they can miss one or catch a good one now and then.

Lists you add yourself need a contact column in config.json, or every lead in them is dropped for having no name.

## Before a rep may call

Both checks run last, on every lead, and again right before the call sheet and right before leads are handed out. Neither has an off switch. **A new copy holds every lead until the first Do Not Call list is in.** A held lead is not lost: it is checked again on every run and comes through by itself once the list or the registration is there.

**National Do Not Call Registry.** The company selling signs up as the seller at telemarketing.donotcall.gov and picks its area codes.

1. Download the Full List for each area code, as flat text. Not the Change List, and not XML.
2. Make a folder named for the day you downloaded it, and put the files in it, zipped or not: data/do-not-call/2026-12-29/
3. Do it again at least every 31 days. The registry's rule is that no call may rely on an older list.

- A number on the list is dropped, with that reason.
- A lead is held when its area code has no list, or the newest one is more than 31 days old.
- Each lead carries the last day its check is good for, on the call sheet and in what the rep reads. After that day, do not call it until it has been checked again. A lead already handed to Lamp is not checked again by this engine.
- python3 run.py status shows which area codes are covered and names any file it could not read.
- python3 run.py check shows which area codes have the most leads waiting, so you know which to pick.

The lists stay on this machine. data/ is kept out of git, so they never go in the repo.

**State registration.** Some states make a commercial financing broker register before working with businesses there. Those states are listed under register_first in config.json, starting with Connecticut (Department of Banking) and Virginia (State Corporation Commission). While a state has no registration number there, its leads are held. Put the number between the quotes to let them through, and add a line for any other state that needs one. This list is a starting point, not legal advice: check each state's rule before calling there.

## UCC filings: two call windows

A business known only from a UCC filing is called when the filing is fresh (0 to 30 days) and again about three months out (60 to 120 days). In between it waits and comes back by itself. Each run reads half from each window and takes turns between them. Change the days under ucc_timing, and in the "windows" of each UCC source.

## The free public lists

| List | Phone in the list | Person's name in the list | Updated |
| --- | --- | --- | --- |
| Federal trucking companies (US DOT) | yes | yes | daily |
| Washington State contractors | yes | yes | regularly |
| Oregon contractors | yes | yes | regularly |
| Connecticut UCC filings | no | no | regularly |
| Colorado UCC filings | no | no | regularly |
| Oregon UCC filings | no | no | monthly, last month only |

The column names were read from each list's public description on 2026-12-29. **Run python3 run.py check before the first real day.** It reads every list for real, does the look-up, and prints how many leads came through. It saves nothing and sends nothing, and its report has counts only. A list that has changed or moved shows up there as "did not answer".

**Get the free app token before the first real day.** Without one, the federal trucking list answered "too many requests" after a few questions on 2026-12-29, though its main list still came through. The engine waits and asks again up to three times, but it cannot look up hundreds of names there without a token. A free token from any of these open-data sites goes in the environment as OPEN_DATA_APP_TOKEN.

What the lists gave on 2026-12-29, read once by hand with the same questions and rules: about 79 in 100 trucking companies, 75 in 100 Washington contractors and 69 in 100 Oregon contractors came through with a phone and a name. The UCC lists gave far fewer: the look-up found both for about 16 in 100 Oregon businesses, and for almost none in Connecticut and Colorado.

## The free look-up

UCC filings name the business but give no phone. The look-up asks these free directories for the business by name: the federal trucking list, the national registry of health providers, the Washington and Oregon contractor lists, New York City's building license list and New York State's contractor registry.

It only takes a number when it is sure: the name must match exactly, the state must match, and the directory must show one number for it. A wrong number is worse than none. So it finds truckers, contractors and medical offices well, and will miss most shops, restaurants and salons, because no free public directory it knows lists their phones.

## Setting it up

1. Try the public lists: python3 run.py check. Nothing is saved.
2. Copy config.example.json to config.json and set the numbers with your funders: states, minimum months in business, minimum monthly revenue, excluded industries, signal points and tier cut-offs.
3. Put the Do Not Call lists in data/do-not-call/, and any state registration numbers under register_first (see "Before a rep may call").
4. The free public lists are already filled in. To add a file or another dataset, copy one of the examples and map its columns. Put downloaded files in data/inbox/.
5. Set the push secret in the environment as LAMP_ENGINE_PUSH_SECRET. It must equal ENGINE_PUSH_SECRET in getlamp.app's settings. Keep it in Lamp's password manager, never in a file in this folder.
6. Try it: python3 run.py daily (a dry run), then python3 run.py daily --live.

config.json and data/ are kept out of git on purpose: they hold Lamp's settings, lead data and Do Not Call lists.

## Commands

- python3 run.py collect: read every source
- python3 run.py score: tier every lead not yet handed out
- python3 run.py lookup: look for missing phones and names in the free directories
- python3 run.py check: try every list for real and print counts; saves nothing
- python3 run.py drops [file.csv]: count why leads were dropped or held, and write the list
- python3 run.py sheet [file.csv]: write the call sheet
- python3 run.py push [--live]: hand leads to reps (dry run without --live)
- python3 run.py suppress VALUE WHY: add a phone, email or business name to do-not-contact
- python3 run.py status: what is in the store, and which area codes have a current Do Not Call list
- python3 run.py daily [--live]: all of the above in order

To run it every weekday morning, schedule python3 run.py daily --live with cron (Linux), launchd (Mac) or Task Scheduler (Windows), with LAMP_ENGINE_PUSH_SECRET set for that job.

## Stopping it

- **A run that is going now:** press Ctrl+C in the window it is running in. Leads it already handed to Lamp stay marked as handed out. If it stops in the middle of a hand-off, the next run sends that batch again and Lamp updates those leads instead of adding them twice.
- **The weekday schedule:** take the job out of the scheduler. Nothing runs until you put it back.
  - Mac (launchd): run launchctl bootout gui/$(id -u) ~/Library/LaunchAgents/NAME.plist (NAME is the job's file), then move that file out of LaunchAgents so it does not start again at the next login.
  - Linux (cron): run crontab -e and delete the run.py daily --live line, or put # in front of it.
  - Windows: in Task Scheduler, right-click the task and choose Disable.
- **Keep it collecting but hand nothing to reps:** change the scheduled job to python3 run.py daily, without --live. It still collects, scores and writes the call sheet, and sends nothing to Lamp.
- **Stop one source:** take it out of config.json.
- **Check that it stopped:** python3 run.py status shows how many leads have been handed out. After the next scheduled time that number should not have gone up, and no new engine leads should appear in the portal.

## Where MCA leads usually come from

- **UCC filings.** A business with a recent UCC-1 has used financing against its assets or receivables, often a merchant cash advance. Each state's Secretary of State keeps them; many offer bulk exports or paid data feeds.
- **New business registrations.** State business registries list newly formed companies. They are new, so most fail the time-in-business check until they age; keep them and re-score.
- **Permits and licenses.** Building permits, contractor licenses and trade licenses show businesses that are active and growing. Many cities and states publish them as open data.
- **Bought or shared lists.** Data vendors sell business lists with phones and revenue bands. Check how the vendor got consent before calling or texting from them.

## Rules of the road for MCA outreach

- An MCA is the purchase of a share of future receivables, not a loan. Never call it a loan in scripts, emails or ads.
- Calls and texts are covered by the TCPA. Many numbers on the public lists are owners' cell phones. The engine checks the National Do Not Call Registry and Lamp's own do-not-contact list. Get consent before using an autodialer or texting a mobile number.
- When someone asks not to be contacted, add them right away with python3 run.py suppress. The engine never sends a suppressed business again.
- Several states (for example New York, California, Utah and Virginia) require written disclosures on commercial financing offers, MCAs included. That happens at the offer, in Lamp's own process, not in this engine.
- Use public and licensed data only, as each source's terms allow.

## What is in the folder

- run.py: the commands
- engine/normalize.py: cleaning names, phones, states and emails
- engine/store.py: the lead store (data/leads.sqlite) and the do-not-contact list
- engine/sources/: CSV files and open-data datasets
- engine/contact_rule.py: the number and name rule
- engine/lookup.py: the free phone and name look-up
- engine/call_checks.py: the Do Not Call and state registration checks
- engine/check.py: the trial run's report
- engine/score.py: the fit checks and the A, B, C score
- engine/sheet.py: the call sheet
- engine/portal.py: handing leads to getlamp.app
- tests/: run with python3 -m unittest discover tests

## Ideas for later

Ways to grow it, each as its own step: more sources (one file per source in engine/sources/) and downloading the Do Not Call lists automatically.
