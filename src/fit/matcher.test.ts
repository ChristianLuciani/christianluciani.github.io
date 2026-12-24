/**
 * Fit explorer (#145 §2.3): con la JD real de Blacksmith, MCP/agentes/Node
 * matchean con evidencia linkeada; LangChain y el SDK de Anthropic salen como
 * gaps declarados. Sin LLM, sin score opaco, sin evidencia inventada.
 */
import { describe, expect, it } from "vitest";
import { extractRequirements, matchJd, matchTerm, norm, termMatches } from "./matcher.ts";
import { PROFILE } from "../data/profile.generated.ts";
import type { CvProfile } from "../data/profile.types.ts";
import { blacksmith } from "../content/clients/blacksmith.ts";

const P = PROFILE as unknown as CvProfile;

describe("matcher determinista sobre la JD de Blacksmith", () => {
  const result = matchJd(blacksmith.jd, P);

  it("segmenta el JD en requisitos", () => {
    expect(result.summary.total).toBeGreaterThanOrEqual(6);
    expect(extractRequirements(blacksmith.jd).length).toBe(result.summary.total);
  });

  it("MCP, agentic workflows, internal tools, Python/Node y English matchean con evidencia", () => {
    const byText = new Map(result.requirements.map((r) => [r.text.toLowerCase(), r]));
    for (const needle of ["mcp server", "agentic workflows", "internal tools", "python/node", "english"]) {
      const req = [...byText.entries()].find(([text]) => text.includes(needle));
      expect(req, `requisito con "${needle}"`).toBeTruthy();
      expect(req![1].status, `"${req![0]}" con evidencia`).toBe("evidence");
      expect(req![1].evidence.length).toBeGreaterThan(0);
    }
  });

  it("regla compuesta proveedor AND concepto (#178, pase 9): 'OpenAI/Anthropic tool use' es gap honesto (ZENTROPY ingiere exports, no demuestra tool use)", () => {
    const byText = new Map(result.requirements.map((r) => [r.text.toLowerCase(), r]));
    const toolUseProvider = [...byText.entries()].find(([text]) => text.includes("tool use"))!;
    expect(toolUseProvider[1].status).toBe("gap");
    expect(toolUseProvider[1].evidence).toEqual([]);
    // sin proveedor nombrado, "tool use" sí matchea (ACP/agentes del SSOT)
    expect(matchJd("tool use", P).requirements[0].status).toBe("evidence");
    // y "2+ years Python … OpenAI API" tampoco: ningún claim nombra ambos
    const composed = matchJd("2+ years Python experience building with the OpenAI API", P).requirements[0];
    expect(composed.status).toBe("gap");
  });

  it("la evidencia linkea a proyectos/PRs reales del perfil (o es claim del SSOT)", () => {
    for (const req of result.requirements.filter((r) => r.status === "evidence")) {
      for (const ev of req.evidence) {
        expect(ev.claim.length).toBeGreaterThan(10);
        if (ev.url) expect(ev.url).toMatch(/^https:\/\//);
      }
    }
    const mcp = result.requirements.find((r) => r.text.toLowerCase().includes("mcp"))!;
    expect(mcp.evidence.some((e) => e.claim.toLowerCase().includes("mcp"))).toBe(true);
  });

  it("honestidad: proveedor solo da evidencia del proveedor (concepto llm-provider); LiteLLM/Ollama no cuentan", () => {
    // "OpenAI" solo → evidence vía ZENTROPY (nombra ChatGPT/Claude), sin llm genérico
    const alone = matchTerm("OpenAI", P);
    expect(alone.status).toBe("evidence");
    for (const ev of alone.evidence) {
      expect(norm(ev.source)).toMatch(/openai|anthropic|claude|chatgpt|gpt/);
    }
    expect(matchTerm("Anthropic", P).status).toBe("evidence");
  });

  it("lista cerrada: 'LiteLLM / Ollama' o 'LLM orchestration' solos NO son evidencia de OpenAI/Anthropic", () => {
    const localFirst = {
      skills: [{ name: "Technological Sovereignty", keywords: ["self-hosting", "LiteLLM / Ollama"] }],
      projects: [],
      artifacts: [],
      experience: [{ role: { en: "Dev" }, org: "x", start: "2020", end: "present", highlights: { en: ["LLM orchestration"] } }],
      languages: []
    } as unknown as CvProfile;
    const r = matchJd("OpenAI/Anthropic tool use", localFirst);
    expect(r.requirements[0].status).toBe("gap");
    expect(r.requirements[0].evidence).toEqual([]);
  });

  it("honestidad: 'internal tools' matchea por CLI/pasco/internal, no por 'engineering'", () => {
    const internal = result.requirements.find((r) => r.text.toLowerCase().includes("internal tool"))!;
    expect(internal.status).toBe("evidence");
    for (const ev of internal.evidence) {
      expect(ev.source.toLowerCase()).toMatch(/internal|cli|pasco/);
    }
  });

  it("sweep de cobertura derivable: TODO keyword de skills[] del SSOT pedido como requisito da evidencia QUE LO NOMBRA", () => {
    // El instrumento que termina con la clase 2: la cobertura se deriva del
    // SSOT y la evidencia no se fabrica — cada claim debe contener el keyword
    // pedido (frontera de palabra), no cualquier otro keyword del vocabulario.
    const keywords = P.skills.flatMap((s) => [...(s.keywords ?? []), ...(s.geoKeywords ?? [])]);
    expect(keywords.length).toBeGreaterThan(10);
    for (const keyword of keywords) {
      const r = matchTerm(keyword, P);
      expect(r.status, `keyword "${keyword}" debe ser evidencia`).toBe("evidence");
      expect(r.evidence.length).toBeGreaterThan(0);
      // al menos una evidencia nombra el keyword (los conceptos curados pueden
      // sumar hermanos del mismo concepto, p. ej. A2A para ACP)
      const namesIt = r.evidence.some((ev) => termMatches(norm(ev.source), keyword));
      expect(namesIt, `evidencia de "${keyword}" debe nombrarlo: ${r.evidence.map((e) => e.claim.slice(0, 50)).join(" | ")}`).toBe(true);
    }
  });

  it("frontera de TOKEN (#178): 'C' no matchea C#/C++/Objective-C; 'c++' sí matchea 'c++'; 'node' sí matchea 'node.js' y 'python/node'", () => {
    expect(termMatches("c++", "c")).toBe(false);
    expect(termMatches("c#", "c")).toBe(false);
    expect(termMatches("objective-c", "c")).toBe(false);
    expect(termMatches("c++", "c++")).toBe(true);
    expect(termMatches("node.js and beyond", "node")).toBe(true);
    expect(termMatches("python/node", "node")).toBe(true);
    expect(termMatches("anode maintenance", "node")).toBe(false);
    expect(matchTerm("C#", P).status).toBe("gap");
    expect(matchTerm("Objective-C", P).status).toBe("gap");
    expect(matchTerm("Anode maintenance", P).status).toBe("gap");
    expect(matchTerm("C", P).status).toBe("evidence");
    expect(matchTerm("C++", P).status).toBe("evidence");
    expect(matchTerm("Java", P).status).toBe("evidence");
    expect(matchTerm("SQL", P).status).toBe("evidence");
  });

  it("guion como prefijo de compuesto (#178, pase 8): python-based / node-based / mcp-server matchean", () => {
    expect(termMatches("python-based tooling", "python")).toBe(true);
    expect(termMatches("node-based", "node")).toBe(true);
    expect(termMatches("mcp-server", "mcp")).toBe(true);
    expect(matchJd("Python-based tooling", P).requirements[0].status).toBe("evidence");
    expect(matchJd("MCP-based agents", P).requirements[0].status).toBe("evidence");
    // y el sufijo con guion sigue bloqueado
    expect(termMatches("objective-c", "c")).toBe(false);
  });

  it("regla estructural clase 2: tokens genéricos sueltos no son requisito — 'async programming' es gap, no evidencia de idiomas", () => {
    const r = matchJd("async programming", P);
    expect(r.requirements).toHaveLength(1);
    expect(r.requirements[0].text).toBe("async programming");
    expect(r.requirements[0].status).toBe("gap");
    expect(r.requirements[0].evidence).toEqual([]);
    // y la JD real sigue matcheando English por la frase "async English"
    const english = result.requirements.find((q) => q.text.toLowerCase().includes("english"))!;
    expect(english.status).toBe("evidence");
  });

  it("si el SSOT no nombrara al proveedor, el requisito sería gap (regla provider)", () => {
    const fakeProfile = {
      skills: [{ name: "Physics", keywords: ["x-ray"] }],
      projects: [],
      artifacts: [],
      experience: [],
      languages: []
    } as unknown as CvProfile;
    const r = matchJd("OpenAI/Anthropic tool use", fakeProfile);
    expect(r.requirements[0].status).toBe("gap");
  });

  it("el proveedor NOMBRADO es el que debe aparecer en la evidencia (#178, pase 8)", () => {
    // perfil sintético con sólo Claude: "OpenAI tool use" → gap, "Anthropic tool use" → evidence
    const onlyClaude = {
      skills: [],
      projects: [
        { name: "X", description: { en: "Uses Claude API for tool calls" }, published: false, links: [], keywords: ["claude"], evidence: [] }
      ],
      artifacts: [],
      experience: [],
      languages: []
    } as unknown as CvProfile;
    expect(matchJd("OpenAI tool use", onlyClaude).requirements[0].status).toBe("gap");
    expect(matchJd("Anthropic tool use", onlyClaude).requirements[0].status).toBe("evidence");
    // con el perfil real, proveedor + capacidad matcheados exigen claim con AMBOS → gap honesto
    expect(matchJd("OpenAI/Anthropic tool use", P).requirements[0].status).toBe("gap");
  });

  it("trigger de proveedor derivado de la MISMA lista cerrada (#178, pase 10): Claude/ChatGPT/GPT disparan la regla", () => {
    // proveedor nombrado por alias (claude/chatgpt/gpt) + capacidad → gap si ningún claim nombra ambos
    for (const t of ["Claude tool use", "ChatGPT tool use", "GPT-4 function calling"]) {
      const r = matchTerm(t, P);
      expect(r.status, `${t} sin claim que nombre proveedor+capacidad debe ser gap`).toBe("gap");
      expect(r.evidence).toEqual([]);
    }
    // proveedor solo → evidence que lo nombra (el SSOT sí nombra Claude vía ZENTROPY)
    const claude = matchTerm("Claude", P);
    expect(claude.status).toBe("evidence");
    expect(claude.evidence.some((ev) => termMatches(norm(ev.source), "claude"))).toBe(true);
    // y el fix del pase 9 se sostiene
    expect(matchTerm("OpenAI/Anthropic tool use", P).status).toBe("gap");
    expect(matchTerm("tool use", P).status).toBe("evidence");
  });

  it("sweep compuesto (#178): keyword + 'via the OpenAI API' — toda evidencia nombra keyword Y proveedor", () => {
    const keywords = P.skills.flatMap((s) => [...(s.keywords ?? []), ...(s.geoKeywords ?? [])]);
    for (const keyword of keywords) {
      const r = matchTerm(`${keyword} via the OpenAI API`, P);
      for (const ev of r.evidence) {
        const src = norm(ev.source);
        expect(termMatches(src, keyword), `evidencia de "${keyword}" debe nombrarlo: ${ev.claim.slice(0, 50)}`).toBe(true);
        expect(/openai|chatgpt|gpt/.test(src), `evidencia de "${keyword}" debe nombrar al proveedor: ${ev.claim.slice(0, 50)}`).toBe(true);
      }
    }
  });

  it("LangChain/LangGraph es gap declarado", () => {
    const langchain = result.requirements.find((r) => r.text.toLowerCase().includes("langchain"))!;
    expect(langchain.status).toBe("gap");
    expect(langchain.evidence).toEqual([]);
  });

  it("Anthropic SDK / LangChain como requisitos sueltos también son gap", () => {
    const synthetic = matchJd("LangChain · Anthropic SDK · MCP", P);
    const byText = new Map(synthetic.requirements.map((r) => [r.text, r]));
    expect(byText.get("LangChain")!.status).toBe("gap");
    expect(byText.get("Anthropic SDK")!.status).toBe("gap");
    expect(byText.get("MCP")!.status).toBe("evidence");
  });

  it("el resumen es honesto: N de M con evidencia, sin score", () => {
    expect(result.summary.withEvidence).toBe(
      result.requirements.filter((r) => r.status === "evidence").length
    );
    expect(result.summary.withEvidence).toBeGreaterThan(0);
    expect(result.summary.withEvidence).toBeLessThan(result.summary.total);
  });

  it("no inventa evidencia: el source verbatim de cada claim está en el perfil", () => {
    const corpus = JSON.stringify(P);
    for (const req of result.requirements) {
      for (const ev of req.evidence) {
        expect(corpus).toContain(ev.source);
      }
    }
  });
});

describe("matcher — currentRole servido como string (profile.json sin experience)", () => {
  it("da evidencia desde currentRole cuando matchea el vocabulario del perfil", () => {
    const profile = {
      currentRole: "Strategic Systems Consultant",
      experience: [],
      projects: [],
      skills: [{ name: "Estrategia", keywords: ["strategic"] }],
      languages: [],
      artifacts: []
    } as unknown as CvProfile & { currentRole?: string };
    const result = matchJd("strategic consulting", profile);
    const req = result.requirements[0];
    expect(req.status).toBe("evidence");
    expect(req.evidence.some((e) => e.claim.includes("Strategic Systems Consultant"))).toBe(true);
    // source verbatim: el string servido en profile.json.
    expect(req.evidence.some((e) => e.source === "Strategic Systems Consultant")).toBe(true);
  });

  it("sin currentRole ni experience no inventa evidencia (gap declarado)", () => {
    const profile = {
      experience: [],
      projects: [],
      skills: [],
      languages: [],
      artifacts: []
    } as unknown as CvProfile;
    const result = matchJd("strategic consulting", profile);
    expect(result.requirements.every((r) => r.status === "gap")).toBe(true);
  });
});
