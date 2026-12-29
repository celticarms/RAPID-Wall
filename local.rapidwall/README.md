# RAPID Wall · Orbital Cover

A single-player Dropnauts mod inspired by Unit_B5's suggestion for folding infantry cover on open battlefields.

## Deploy a line

1. In a tactical battle with your megaship in orbit overhead, open **Orbital** (default **K**) and choose **RAPID Wall**. If the weapon list is folded, expand it and select the **Orbital** tab.
2. Hold the left mouse button and drag along the ground. A click alone drops one section. The preview shows cost. Turquoise sections are clear. Red crosses indicate gaps.
3. Release to launch, or cancel with **Esc** or right-click. If paused, resume to see the stakes fall and unfold.
4. Move infantry within about a metre of the panels, on the side away from incoming fire. Crouch for better protection. Enemies can use the other side.

Each 3 m section has 140 HP and costs 3 ship supply. A drop covers up to 18 m. The rack reloads for 24 campaign seconds after the first section opens. Either high or low orbit works. The ship must be in position and clear of orbital combat.

Drag from the end you want to protect first. The mod skips obstacles, units, landing pads, unsafe ground and sections you cannot afford. The strike checks again at impact and on opening. Only completed sections spend supply. The stakes deal no impact damage.

## Install and save

Copy the **local.rapidwall** folder into the folder opened by **Mods → Open mods folder**. Enable **RAPID Wall**, allow **Run code**, then choose **Reload mods**. Leave the folder name unchanged.

Use a separate save. The game saves deployed panels with its normal FOB structures on persistent sites. Mission sites follow the game's own cleanup rules. Finish the drop before saving or leaving the site. In-flight stakes are temporary and do not resume on load. Removing the mod uses Dropnauts' normal missing-building handling. Reauthorize the script after updates to keep the model and planner available.

Version 0.1.3 restores the wall model on Steam build 27744807 and follows the redesigned weapon drawer when you fold it or switch tabs. Existing wall IDs and the reload timer are unchanged. After updating, allow **Run code** again and select **Reload mods** before opening a save.

Targeting uses the internal tactical planner, site navigation, renderer and FOB construction methods. Updates can change them. The orbital action is disabled in active co-op sessions and visits. The gameplay mod must still match across players. It does not change galaxy generation, weapon stats or orbital raid settings.

## Model

The deployed prop and the six moving parts share the same 1,200-triangle Blender model. The game packs the deployed mesh into one prop. Graphics mods such as Clear Light can add triangles to that prop without changing the wall's footprint or cover. The Blender preview shows three deployment stages. Ground, lighting, particles and title are presentation elements.
