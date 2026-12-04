// All surf spots, in the order they appear on the home screen.
import nazare from "./nazare.js";
import pipeline from "./pipeline.js";
import mavericks from "./mavericks.js";
import jbay from "./jbay.js";
import teahupoo from "./teahupoo.js";

export const SPOTS = [nazare, pipeline, mavericks, jbay, teahupoo];
export const spotById = (id) => SPOTS.find((s) => s.id === id);
