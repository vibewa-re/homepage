// Writes the site to dist/, filling index.html from the PROJECTS and PEOPLE
// environment variables. Bun reads .env by itself; see .env.example.

import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

const ASSETS = ["style.css", "plate.js", "fonts", "img"];
const SITE = "https://vibewa.re";

function fail(message) {
  console.error(message);
  process.exit(1);
}

const escape = (text) => Bun.escapeHTML(text);

function readProjects() {
  let projects;
  try {
    projects = JSON.parse(process.env.PROJECTS ?? "");
  } catch (error) {
    fail(`PROJECTS must be a JSON array: ${error.message}`);
  }
  if (!Array.isArray(projects) || !projects.length) fail("PROJECTS must be a JSON array with at least one project");
  projects.forEach((project, i) => {
    for (const key of ["name", "url", "description"]) {
      if (typeof project?.[key] !== "string" || !project[key]) fail(`PROJECTS: project ${i + 1} needs a "${key}"`);
    }
    if (!/^https?:\/\//.test(project.url)) fail(`PROJECTS: ${project.name}'s url must start with https://`);
  });
  return projects;
}

function readPeople() {
  const people = (process.env.PEOPLE ?? "").split(",").map((name) => name.trim()).filter(Boolean);
  if (!people.length) fail("PEOPLE must be a comma-separated list of GitHub usernames");
  return people;
}

/**
 * The Discord link preview, as display components:
 * https://docs.discord.com/developers/link-previews/component-embeds
 * Discord shows nothing at all if the payload breaks its rules, so an oversized one fails the build.
 */
function discordEmbed(projects, people) {
  const plain = (text) => text.replace(/[\\`*_~|[\]<>]/g, "\\$&");
  const payload = {
    component: {
      type: 17, // container
      accent_color: 0xa855f7,
      components: [
        { type: 12, items: [{ media: { url: `${SITE}/img/embed.gif` }, description: "Vibeware" }] },
        ...projects.slice(0, 3).map(({ name, url, description }) => ({
          type: 9, // section, with a link button beside the text
          components: [{ type: 10, content: `**${plain(name)}**\n${plain(description)}` }],
          accessory: { type: 2, style: 5, label: "Source", url },
        })),
        { type: 14 },
        { type: 10, content: people.map((name) => `[${plain(name)}](${profile(name)})`).join(" · ") },
      ],
    },
  };
  const json = JSON.stringify(payload).replaceAll("<", "\\u003c");
  const bytes = Buffer.byteLength(json);
  if (bytes > 3000) fail(`The Discord embed is ${bytes} bytes and the limit is 3000. Shorten the first three projects' descriptions.`);
  return json;
}

const profile = (name) => `https://github.com/${encodeURIComponent(name)}`;

const projectList = readProjects();
const peopleList = readPeople();
const projects = projectList.map(({ name, url, description }) => `<li>
        <a href="${escape(url)}">${escape(name)}</a>
        <p>${escape(description)}</p>
      </li>`);
const people = peopleList.map((name) => `<a href="${profile(name)}">${escape(name)}</a>`);

const html = readFileSync("index.html", "utf8")
  .replace("{{embed}}", () => discordEmbed(projectList, peopleList))
  .replace("{{projects}}", () => projects.join("\n      "))
  .replace("{{people}}", () => people.join("\n      "));

rmSync("dist", { recursive: true, force: true });
mkdirSync("dist");
writeFileSync("dist/index.html", html);
for (const asset of ASSETS) cpSync(asset, `dist/${asset}`, { recursive: true });

console.log(`dist/ built: ${projects.length} projects, ${people.length} people`);
