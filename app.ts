import { definePluginApp } from "@get-bb/plugin-sdk/app";
import "./app.css";

// bb keeps a plugin's app.css loaded only while something of the plugin is
// mounted, so this empty content script is what keeps the Palette list fix
// in app.css active in every window.
export default definePluginApp((app) => {
  app.contentScripts.register({ id: "palette-list-scroll", mount() {} });
});
