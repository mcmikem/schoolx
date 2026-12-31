/**
 * Starting points for letters and circulars. Words in [square brackets] are
 * blanks for the writer to fill in.
 */

export interface LetterTemplate {
  key: string;
  name: string;
  recipient: string;
  title: string;
  body: string;
}

export const LETTER_TEMPLATES: readonly LetterTemplate[] = [
  {
    key: "end_of_term",
    name: "End of term",
    recipient: "Dear Parent / Guardian,",
    title: "End of [term] circular",
    body: `We thank God and we thank you for your support during [term] of [year].

The term closes on **[closing date]**. Please collect your child from school by [time].

Next term opens on **[opening date]**. Boarders report on [boarders' reporting date].

Each pupil should return with:

- School fees paid, or the bank slip
- Full school uniform
- [other requirements]

We wish you a restful holiday.

Yours faithfully,`,
  },
  {
    key: "visitation_day",
    name: "Visitation day",
    recipient: "Dear Parent / Guardian,",
    title: "Visitation day",
    body: `You are invited to visit your child on **[visitation date]**, from [start time] to [end time].

Please note the following:

- Only parents, guardians and persons listed with the school will be allowed in
- Bring your child's report card for discussion with the class teacher
- Food items not allowed: [items]
- Kindly leave the school by the closing time

We look forward to seeing you.

Yours faithfully,`,
  },
  {
    key: "parents_meeting",
    name: "Parents' meeting",
    recipient: "Dear Parent / Guardian,",
    title: "Invitation to a parents' meeting",
    body: `You are invited to a parents' meeting on **[meeting date]** at [time] in [venue].

The agenda will be:

- Opening prayer
- Head teacher's report
- [agenda item]
- Any other business

Your attendance is important. Please keep time.

Yours faithfully,`,
  },
  {
    key: "fees_reminder",
    name: "Fees reminder",
    recipient: "Dear Parent / Guardian,",
    title: "Reminder about school fees",
    body: `Our records show that fees for [pupil name], class [class], are not yet fully paid for [term].

| **Item** | **Amount (UGX)** |
| Fees for the term | [amount] |
| Paid so far | [amount paid] |
| **Balance** | **[balance]** |

Please clear the balance by **[deadline]** using [how to pay]. If you have already paid, kindly bring the slip to the bursar's office.

Yours faithfully,`,
  },
  {
    key: "trip_consent",
    name: "Trip consent",
    recipient: "Dear Parent / Guardian,",
    title: "Consent for a school trip",
    body: `The school has arranged a trip for [class] to **[destination]** on **[trip date]**.

The bus leaves school at [departure time] and returns at about [return time]. The cost per pupil is **UGX [amount]**, to be paid by [payment deadline].

Each pupil should carry:

- School uniform
- Packed lunch and drinking water
- [other items]

If you agree to your child going, please confirm your consent in writing to the class teacher by **[reply date]**. Pupils without consent will remain at school.

Yours faithfully,`,
  },
  {
    key: "discipline_summons",
    name: "Discipline summons",
    recipient: "Dear Parent / Guardian of [pupil name], class [class],",
    title: "Request to report to school",
    body: `I regret to inform you that your child has been involved in a matter of discipline: [brief description].

You are requested to report to the head teacher's office on **[date]** at **[time]**, together with your child, so that we can discuss it.

Please treat this as urgent.

Yours faithfully,`,
  },
  {
    key: "recommendation",
    name: "Recommendation",
    recipient: "To whom it may concern,",
    title: "Recommendation for [full name]",
    body: `This is to certify that **[full name]** was a [pupil / member of staff] of this school from [start year] to [end year].

During that time [he / she / they] showed [qualities], and took part in [activities or responsibilities].

I recommend [him / her / them] without reservation. Any help given will be appreciated.

Yours faithfully,`,
  },
  {
    key: "staff_memo",
    name: "Staff memo",
    recipient: "To: All members of staff",
    title: "[subject]",
    body: `Please take note of the following:

- [first point]
- [second point]

This takes effect from **[date]**.

Thank you for your cooperation.`,
  },
  {
    key: "blank",
    name: "Blank letter",
    recipient: "",
    title: "",
    body: `Dear [name],

[Write your letter here.]

Yours faithfully,`,
  },
];
