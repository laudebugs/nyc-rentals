import type { ReactNode } from "react";
import { Link } from "../../components/Link";
import { PageHead } from "../../components/PageHead";
import { AppPage } from "../components/AppPage";

const QUESTIONS = "https://github.com/laudebugs/nyc-rentals/issues";

interface Section {
  title: string;
  points: readonly ReactNode[];
}

const SECTIONS: readonly Section[] = [
  {
    title: "Without an account",
    points: [
      "The buildings you save, your notes and your planned months stay in your own browser. We cannot see them.",
      "One cookie remembers the light or dark theme, if you choose one.",
      "When you press “Near me”, your browser moves the map to where you are. We look up the buildings on that part of the map, and keep no record of it.",
      "We count visits with Cloudflare Web Analytics, which uses no cookies and does not follow you to other sites.",
      "To stop scripts that ask too often, our servers count requests by network address for about a minute.",
    ],
  },
  {
    title: "With an account",
    points: [
      "Google tells us your name, your email address and an account number, so that we know it is you. We do not ask for your Gmail, contacts or calendar, and we keep no key to your Google account.",
      "We keep the buildings you save, with your notes and planned months, so that each of your devices shows them.",
      "We keep your alerts. An alert for affordable homes can hold your household’s size and income, if you put them in the filters. We also keep which homes each alert already told you about.",
      "For each device we keep its kind, such as “iPhone, Safari”, and when it was last used. We do not keep its network address.",
      "A cookie keeps you signed in, for up to 90 days after your last visit.",
    ],
  },
  {
    title: "Emails",
    points: [
      "We write only when an alert has news, and once a day at most. We send no advertising.",
      "Every email has a link that stops all of them, without signing in.",
      "We count how many emails go out and how many people stop them. We do not track whether you open one or press a link in it.",
    ],
  },
  {
    title: "Who else handles it",
    points: [
      "Cloudflare runs our servers, holds the database and delivers the emails.",
      "Google handles the sign-in.",
      "We sell nothing about you, and we give nothing about you to landlords, brokers or advertisers. When you write to a building or a manager, you do so from your own email.",
    ],
  },
  {
    title: "Seeing and deleting it",
    points: [
      <>
        <Link href="/account">Your account</Link> has a button that downloads everything we hold about you, and one that
        deletes it.
      </>,
      "Deleting works at once. Cloudflare keeps copies of the database to repair faults, and those are gone within 30 days.",
      "We keep the account until you delete it.",
    ],
  },
];

const EFFECTIVE_ON = "January 2, 2027";

/** What the site keeps about a person. Change it in the same pull request as the code that changes what is kept. */
export function PrivacyPage() {
  return (
    <AppPage currentHref="" className="privacy">
      <PageHead
        title="Privacy policy"
        summary="NYC Rentals works without an account. With one, we keep only what the alerts and your saved buildings need."
      />
      {SECTIONS.map(({ title, points }) => (
        <section key={title}>
          <h2>{title}</h2>
          <ul>
            {points.map((point, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: the list never changes.
              <li key={index}>{point}</li>
            ))}
          </ul>
        </section>
      ))}
      <section>
        <h2>Questions and changes</h2>
        <p>
          The site is for adults who look for a home. Ask us anything <Link href={QUESTIONS}>on GitHub</Link>, where
          others can read it too, so leave personal details out. When this policy changes, the date below changes with
          it.
        </p>
        <p className="note">In effect since {EFFECTIVE_ON}</p>
      </section>
    </AppPage>
  );
}
