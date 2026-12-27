# What makes a good home

**This is a template.** Your own copy is `criteria.md` in the project root; the `setup` skill writes it with you.

The numbers marked with a setting name come from `config.json`. Change them there, then here, then run `listings eval`, or
`listings commute` if it's under `work` or `commute`: those change how the trips are measured.

## Hard limits (any miss = reject)

| Parameter | Rule | Setting |
|---|---|---|
| Type | Whole apartment or house, no shared homes | |
| Furnished | At least partly. "Unfurnished (flexible)" passes, and we ask | `musts.furnished` |
| Move-in | Not after the latest date. Before the earliest one passes but loses points | `dates.move_in_from`, `dates.move_in_to` |
| Lease | At least 6 months from when we can move in. Under 12 is for emergencies only | `dates.min_lease_months`, `dates.good_lease_months` |
| Commute | Without changes ≤ 75 min, otherwise ≤ 60 min, door to door, on the **slowest** trip of the window, both ways. No trip at all = reject | `musts.commute`, `commute.max_minutes_direct`, `commute.max_minutes` |
| Registration | We must be able to register the address (*folkbokföring*). Not stated = passes, and we ask | `musts.registration` |
| Laundry | A washer **and** dryer in the flat, or a shared laundry room (*tvättstuga*). Not stated = passes, and we ask | `musts.laundry` |
| Dishwasher | Not a must in this template: a home without one only loses points | `musts.dishwasher` |
| Photos | A listing without photos is a reject | |
| Not for sale | A home that is, or will be, for sale while rented out is a reject | |
| Payment | Asked to pay before a viewing = reject (likely scam). Qasa's own deposit doesn't count | |

Rent has no hard limit: above the target it costs points. "Up to 1 tenant" on Qasa isn't a reject either, because landlords
often leave it set wrongly: if there are more of us (`people`), we ask.

**Not seen is not missing.** Photos can prove that something is there, never that it isn't. Something is missing only if the
listing or the landlord says so. Otherwise it's unknown, and we ask.

**Trust the photos** first, then the text. Qasa's amenity list is only a hint.

## Commute (SL), checked with `tools/commute`

From the map pin to the place in `work`, on a normal Tuesday to Thursday. Frequency matters, not one perfect trip.

- The changes counted are the fewest that still give a trip about every 20 minutes, with at most `commute.max_walk_minutes` of
  walking in total
- The trip home is measured the same way, and **the worse way counts**
- Qasa rounds the map pin to about 50 m, which is good enough here

## Score

Only for comparing homes: a low score never rejects one. Every home starts at 5 points. To change the points themselves, edit
`evaluate()` in `tools/listings` and this table together.

| What | Points |
|---|---|
| Each red flag: a suspiciously low price, pushed to talk outside Qasa, photos that don't match the text | −3 |
| Separate shower | +1 |
| Shower over a bathtub | −0.5 |
| Bathtub with no shower | −2 |
| Glazed balcony (*inglasad*) | +2 |
| Open balcony or patio | +1 |
| Balcony only in Qasa's amenity list, not confirmed | −0.5 |
| A room to work in, besides the bedrooms in use (`home.want_work_room`) | +2 |
| Storage in the flat or the cellar (*förråd*) | +1 |
| Washer and dryer in the flat, or a shared laundry room | +1 |
| No laundry, no dishwasher or no registration, when it isn't a must | −0.5 each |
| Kitchen and bathroom in good or new condition | +1 |
| Kitchen or bathroom worn or dated | −0.5 |
| Smaller than `home.good_m2` | −1 per 10 m² |
| Only partly furnished, or not clear (when furnished is a must) | −0.5 |
| Floor plan among the photos | +0.5 |
| Dishwasher not confirmed | −0.5 |
| Rent above `home.target_rent` | −1 per 1,000 SEK |
| Electricity, heating, water or internet confirmed as included | +1 in total |
| Anything to pay on top, or electricity not stated | −0.5 in total |
| Until further notice, with a reason that points to years | +2 |
| Temporary, 12 months or more | −0.5 |
| Shorter than `dates.good_lease_months` | −3 |
| Starts before `dates.move_in_from` | −0.5 |
| Each change on the commute | −3 (`commute.points_per_change`) |
| Slowest trip above `commute.good_minutes`, with a change | −0.5 per 10 min |
| Slowest trip above `commute.good_minutes`, without changes | −0.25 per 10 min |
| Never more than 10 min between trips | +2 |
| More than about 15 min between some trips | −1 |
| More than 12 min of walking on a typical trip | −0.5 |

## Ground floor

[Fine if people can't look in / never / doesn't matter]

## Doesn't matter

[e.g. parking, pet rules, type of stove]
