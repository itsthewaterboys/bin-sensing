# Send items from your own device

Any device that can make a web request can send items to the platform: a Raspberry Pi, a phone, a button or a script. It sends one short piece of text, and never a picture.

1. On a building's Setup screen, add a device and copy its key. The key is shown once.
2. Send this to `/api/v1/items`:

```sh
curl http://localhost:3000/api/v1/items \
  -H "authorization: Bearer $BIN_KEY" \
  -H "content-type: application/json" \
  -d '{
    "message": 1,
    "items": [{
      "id": "my-device-000001",
      "source": "camera",
      "hour": "'"$(date -u +%Y-%m-%dT%H:00:00Z)"'",
      "kind": "paper_mailer",
      "count": 1,
      "confidence": 0.82,
      "size": "medium",
      "model": "my-model-1"
    }],
    "health": [{ "hour": "'"$(date -u +%Y-%m-%dT%H:00:00Z)"'", "view": "clear" }]
  }'
```

The answer is `{"accepted":1,"repeated":0,"health":1}`. Send the same thing again and it says `"accepted":0,"repeated":1`.

### What goes in it

| Field | What it means |
| --- | --- |
| `id` | Your own code for this item, 8 to 64 letters, numbers, dashes or underscores. The same code only counts once, so it is always safe to send again. |
| `source` | `camera`, `staff_tap` (a full button), `pickup` (a scale, with `weight_lb`) or `package_tally` (a package log, with `count`). It has to match the kind of device you added. |
| `hour` | The whole hour. Minutes are refused, because a minute is easier to match to a person. |
| `kind` | One from the Materials screen, or `closed_bag`, `other` or `unsure` |
| `confidence` | How sure the camera was, from 0 to 1 |
| `size` | `small`, `medium` or `large` |
| `model` | The name of the model that saw it |
| `health` | One line an hour while the camera is on: `clear`, `blocked` or `dark`. Without it, the report can't tell an empty bin from a camera that was off. |
| `waiting` | Optional. How many lines are still on the device. |

The exact rules, as JSON Schema, are at `/api/v1/schema`.

### What to do with each answer

| Answer | What it means | What a device should do |
| --- | --- | --- |
| 200 | Saved | Forget those lines |
| 401 or 403 | The key is unknown or retired, or the building has not agreed | Stop, keep the lines and tell someone |
| 413 | Too large. The limit is 500 items or 256 KB. | Send fewer at once |
| 422 | At least one line is wrong, so **nothing** was saved. The answer names the line and field. | Send in smaller batches until the bad line is alone, then set it aside |
| Anything else, or none | A connection or server problem | Keep the lines and try later |

`platform/device/outbox.ts` already does all of this and can be reused.

### What it refuses

- Any field that isn't listed, including a picture, a building or a place. The key decides which building and place an item belongs to.
- Hours in the future, more than 45 days old, or from before the building agreed to take part.
