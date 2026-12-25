// Writes the site to dist/, filling index.html from the PROJECTS and PEOPLE
// environment variables. Bun reads .env by itself; see .env.example.

import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

const ASSETS = ["style.css", "plate.js", "fonts", "img"];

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

const projects = readProjects().map(({ name, url, description }) => `<li>
        <a href="${escape(url)}">${escape(name)}</a>
        <p>${escape(description)}</p>
      </li>`);
const people = readPeople().map((name) => `<a href="https://github.com/${encodeURIComponent(name)}">${escape(name)}</a>`);

const html = readFileSync("index.html", "utf8")
  .replace("{{projects}}", () => projects.join("\n      "))
  .replace("{{people}}", () => people.join("\n      "));

rmSync("dist", { recursive: true, force: true });
mkdirSync("dist");
writeFileSync("dist/index.html", html);
for (const asset of ASSETS) cpSync(asset, `dist/${asset}`, { recursive: true });

console.log(`dist/ built: ${projects.length} projects, ${people.length} people`);
