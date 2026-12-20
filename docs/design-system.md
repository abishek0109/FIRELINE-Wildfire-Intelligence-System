# FIRELINE design system (foundation)

## Product and tone
FIRELINE — **PREDICT · PREVENT · ADAPT · CONTAIN · RECOVER**. A restrained forest operations console: quiet neutral canvas, high-contrast incident states, compact but readable operational data, and explicit provenance labels. Operational decision support only.

## Colour tokens
| Token | Value | Use |
|---|---|---|
| Evergreen | `#102D28` | Sidebar, primary dark surfaces |
| Forest | `#173D35` | Brand and headers |
| Green | `#267A57` | Primary action, safe, selected |
| Soft green | `#E8F2EC` | Supporting surfaces |
| Canvas | `#F4F7F4` | Application background |
| Line | `#E6EBE7` | Card and table boundaries |
| Slate | `#718078` | Secondary labels |
| Critical | `#BD4439` | Critical fire |
| Warning | `#BB721E` | Warning / caution |
| Info | `#34699C` | Informational / simulated indicator |

## Typography and spacing
System sans-serif (Segoe UI on Windows) keeps local startup independent of remote font delivery. Body 11–13 px in the dense console, headings 25 px, card heading 12 px; minimum small labels 9 px and always paired with context. Spacing follows 4/8/12/16/24 px. Cards have 9 px corners, subtle one-pixel borders, no decorative shadows.

## Components
- **Status**: text + dot + tinted background; status is never communicated by colour alone. `LIVE`, `CACHED`, `SIMULATED`, `UNAVAILABLE` are explicit source states.
- **Incident row**: severity icon, incident name/id/region, area and labelled status.
- **Metric card**: label, computed or sourced value, and explanatory source note.
- **Map grid**: 64 × 64 cells; legend covers unburned, burning, burned, contained. Local grid works without basemap tiles.
- **Simulation control**: reset, play/pause, fixed time step, playback speed, elapsed time and derived run metrics.
- **Data table**: compact header hierarchy, row provenance/status, filter input, empty state.
- **Action feedback**: inline toast or explicit unavailable reason; no silent button actions.

## Navigation
Fixed evergreen sidebar with 15 destinations across Command, Intelligence, Operations and Platform. Top bar carries current destination, selected incident, data-mode status, contextual weather and notifications. Collapses on narrow screens; content reflows to one column under 780 px.

## Page wireframes
| Page | Primary content |
|---|---|
| Overview | Incident list, state grid, readiness, conditions and confidence |
| Live Command | Incident state grid, focused incident, response resources |
| Fire Prediction | Availability and input provenance; no forecast absent a validated model |
| Fire Simulation | FireTwin grid, timeline/control, calculated metrics and assumptions |
| Forestverse | Layer selector and synthetic local landscape grid |
| Risk Assessment | Seven assessment statuses with inputs and missing evidence |
| Resource Management | Inventory filter/table, allocation and approval constraints |
| Multi-Agent Coordination | Seven specialist statuses, run action, human approval boundary |
| Scenario Comparison | Matched-condition gate and computed-outcome availability |
| Dataset Management | Versioned layer registry, source status, file selection |
| Model Training | Model target, validated dataset gate, evaluation requirements |
| Alerts & Monitoring | Source-labelled alert register and links to relevant action |
| Afterburn | Local grid burn metrics and explicit missing impact layers |
| Reports & Analytics | Computed local-run summary and JSON export |
| System Administration | Service status, offline state and safeguards |

## Responsive rules
At 1100 px, sidebar and map support column narrow. At 780 px, sidebar icon rail and one-column content. At 480 px, metrics use compact two-column cards, controls wrap, and right-side simulation metrics stack. Grid stays square on phones.
