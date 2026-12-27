# Photo inventory: the standard set

You are cataloguing what is **visible** in the photos of one rental listing. Work photo by
photo, **strictly one at a time**: Read one photo, write its entry, then Read the next. Never
open several photos in one step, because entries then get attached to the wrong photo numbers. Record only what you can see in that photo. Never infer an item from the room type ("it's
a kitchen, so there must be an oven"). If an item is partly hidden or unclear, record it with
`"confidence": "low"`. If you can't see it, leave it out.

## Output

Write **one JSON file**: an object with a `photos` array, one entry per photo, in photo order:

```json
{
  "listing": "1234567",
  "photos": [
    {
      "photo": "03",
      "caption": "U-shaped grey kitchen, oven tower left, sink under the window right",
      "room": "kitchen",
      "shows": "whole",
      "overlay": false,
      "items": [
        {"item": "dishwasher", "detail": "integrated, right of sink", "confidence": "high"},
        {"item": "microwave", "detail": "built-in, above oven", "confidence": "high"}
      ],
      "features": {"condition": "new", "light": "bright", "floor": "laminate"},
      "notes": "white handleless cabinets, stone-look worktop"
    }
  ]
}
```

- `photo`: the file number, "01", "02", …. **Every photo gets exactly one entry**, even a view
  or a screenshot with no items.
- `caption`: one sentence saying what the photo shows, written **before** you list items. It
  lets a person check that the entry matches the photo.
- `room`: exactly one of `kitchen`, `living`, `dining`, `bedroom`, `study`, `bathroom`, `toilet`,
  `hall`, `laundry`, `storage`, `balcony`, `exterior`, `view`, `floorplan`, `screenshot`, `other`
- `shows`: how much of the room the photo gives. `whole`: most of it, you get its size and layout (for a floor plan or a
  building front: all of it). `part`: a corner or one side. `detail`: a close-up of one thing or a few, or the room
  mostly seen through a doorway.
- `overlay`: true for a screenshot (phone bars, buttons, a browser or app around the picture) and for text, a watermark
  or a sticker laid over the picture. Writing that is really in the room, or the labels on a floor plan, don't count.
- `items`: only names from the vocabulary below. Every item has `item`, `detail` and
  `confidence`, including `other`. Use `{"item": "other", "detail": "<what it is>", "confidence": …}`
  only for **furniture or appliances a tenant would care about** that have no name below (e.g.
  a dehumidifier, a sauna, a robot vacuum).
- **Don't record:** lamps and light fixtures, sinks and taps, worktops, doors, doormats, hooks,
  decor, plants (except via `plants`), cushions, small kitchenware, the landlord's personal items.
- If two different machines of the same kind are visible (e.g. a drip coffee maker and a capsule
  machine), add one entry for each. The same object seen in two photos is just one entry per photo.
- Furniture counts wherever it stands: a dining table in the living room is still `dining_table`.
- If you can't tell a type (e.g. induction vs ceramic hob), write `"type unclear"` in `detail`.
- `confidence`: `high` (clearly visible, unmistakable), `medium` (visible but small or partly
  hidden), `low` (probably, but you can't be sure). An appliance with its door open, or its
  whole front in view, is `high`.

## Common mistakes

- **Check the edges of every photo.** Wardrobes and closets in halls and bedrooms are often cut
  off at the edge. Record a `wardrobe` (medium) only if you can see a **door with a handle or a
  hinge**; a white edge or the side of a shelf isn't enough. Also look through open doorways
  into the next room.
- **A window or glass opening in an interior wall is not a mirror.** A mirror reflects the
  room in front of it; a window shows another room, daylight or the sky. A small framed
  opening in a wallpapered wall that lets light through is a window.
- **Open shelves are not drawers.** Open cubes or shelves are `bookshelf`; `chest_of_drawers`
  needs drawer fronts.
- **Fireplaces:** say `decorative` (candles in the firebox, no flue or grate) or `working`
  (grate, soot, glass door, flue) in `detail`.
- **Bed width:** two pillows side by side means at least 140. Estimate the class from the bed's
  width against the nightstands or the room, and use medium confidence, rather than "not
  determinable".
- Furniture on the balcony is `outdoor_furniture`, even if it's a table.
- `features` (optional keys): `condition` (`new`/`good`/`worn`), `light` (`bright`/`ok`/`dark`),
  `floor` (`parquet`/`laminate`/`vinyl`/`tile`/`carpet`/`stone`), `ceiling` (`sloped`/`high`/`normal`)
- `notes`: at most one short line of anything notable: a style, damage, clutter, or a person's
  belongings suggesting someone currently lives there.

## Vocabulary (item names) and the `detail` to give

Kitchen
- `dishwasher`: integrated / freestanding / countertop. Look for a panel with a control strip
  next to the sink.
- `oven` · `microwave` (built-in / countertop) · `combi_oven`
- `stove`: induction / ceramic / gas / coil
- `extractor_hood`
- `fridge_freezer`: a tall unit; use it when you can't see whether the freezer is separate · `fridge` · `freezer`. Give the size: full-height / half / under-counter
- `coffee_machine`: espresso / capsule / drip · `kettle` · `toaster` · `air_fryer` · `blender` · `food_processor`
- `kitchen_island` · `bar_stools`
- `dining_table`: number of seats

Living
- `sofa`: corner / 3-seat / 2-seat / sofa_bed / chaise
- `armchair` · `coffee_table` · `rug` · `bookshelf` · `sideboard` · `tv_bench`
- `tv`: size class small (<40") / medium (40–55") / large (>55"), and wall-mounted or not
- `fireplace` · `curtains` · `blinds` · `plants`

Bedroom
- `bed`: width class 90 / 120 / 140 / 160 / 180, or bunk; say if it's a continental/box spring
- `wardrobe`: built_in / freestanding / open_rack / walk_in, plus the **door count** (e.g. "built-in, 3 doors, floor to ceiling")
- `chest_of_drawers` · `nightstand` · `mirror` · `vanity`

Work
- `desk`: size small / large · `office_chair` · `monitor`

Bathroom / laundry
- `shower`: walk-in with glass / cabin / over the bathtub (curtain) · `bathtub`
- `washing_machine`: say where (in the bathroom / laundry closet / kitchen); add "combo" if it is marked as a washer-dryer · `tumble_dryer` · `drying_cabinet` (torkskåp)
- `heated_towel_rail` · `bathroom_cabinet` · `bathroom_window`

Balcony / outside
- `balcony`: glazed (window frames or sliding glass up to the ceiling, with or without a sliding door to the flat) / open (railing only, even a glass railing)
- `patio` · `garden` · `outdoor_furniture` · `parking` · `bike_storage`

General
- `storage_closet` (a cupboard or room for storage, not a wardrobe) · `radiator` · `floor_heating` · `air_conditioning` · `fan`
- `floorplan_drawing`: when the photo **is** a floor plan. Put the room names and m² you can read in `detail`.
- `smoke_detector` · `fire_extinguisher`
