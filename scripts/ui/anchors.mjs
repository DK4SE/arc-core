/** Cones and lines that start at whoever uses them: dnd5e lets them be placed anywhere, here they turn around the token. */
import { listen } from "../entrance.mjs";
import { setting } from "../shared.mjs";
import { tokenOf } from "../foundry/facts.mjs";
import { turnedTo } from "../engine/anchor.mjs";
import { client } from "./session.mjs";
import { showBanner, hideBanner } from "./overlay.mjs";

const TURNING = ["cone", "line"];
/** A spell with a range, such as one that puts a line somewhere else, stays free. */
const startsHere = ({ target, range }) =>
  TURNING.includes(target?.template?.type) && !(Number(target.template.count) > 1) && !(Number(range?.value) > 0);

export function registerAnchors() {
  listen("dnd5e.preCreateMeasuredTemplate", activity => {
    const token = tokenOf(activity.actor);
    if (!setting("enabled") || !client("anchorAreas") || !token?.object || !startsHere(activity)) return;
    if (token.parent === canvas.scene) anchorNext(token, activity.item.name);
  });
}
/** The next area that Foundry asks a place for. After it, the layer is as it was. */
function anchorNext(token, title) {
  const layer = canvas.regions;
  layer.placeRegions = async function (data, options = {}) {
    delete layer.placeRegions;
    showBanner(title, `The area turns around ${token.name} with the mouse. Click to use it. Right-click to cancel.`);
    const s = canvas.grid.size,
      box = { x: token.x, y: token.y, width: token.width * s, height: token.height * s };
    try {
      return await this.placeRegions(data, {
        ...options,
        onMove: ({ shape, position, snap }) => {
          shape.updateSource(turnedTo(box, position, snap ? s / 2 : 0));
          return false;
        }
      });
    } finally {
      hideBanner();
    }
  };
}
