import { k3if } from "./_k3.mjs";
import { GraphBuilder, bfsPath as fungiBfsPath } from "../../devtools-project-graph/host/index.mjs";
export const DEFAULT_PROJECT_GRAPH_SCAN_POLICY = {
    include: ["README.md", "docs/**", "packages/**", "" + ["packages","ts"].join("-") + "/**"],
    exclude: ["**/dist/**", "**/.build-dev/**", "**/.build-dev-*/*", "**/node_modules/**", "**/.env", "**/*.log"],
    sources: ["markdown", "galerina-source", "typescript", "json-report", "schema"],
    allowModelExtraction: false,
    redactSecrets: true,
    commitGeneratedGraph: false,
};
export const DEFAULT_PROJECT_GRAPH_BACKEND_POLICY = {
    preferred: ["Galerina_native", "graphify", "future_standard"],
    allowGitBackends: false,
    requirePinnedGitRef: true,
    allowModelExtractionBackends: false,
};
export function defineProjectGraphScanPolicy(policy = {}) {
    return {
        include: policy.include ?? DEFAULT_PROJECT_GRAPH_SCAN_POLICY.include,
        exclude: policy.exclude ?? DEFAULT_PROJECT_GRAPH_SCAN_POLICY.exclude,
        sources: policy.sources ?? DEFAULT_PROJECT_GRAPH_SCAN_POLICY.sources,
        allowModelExtraction: policy.allowModelExtraction ??
            DEFAULT_PROJECT_GRAPH_SCAN_POLICY.allowModelExtraction,
        redactSecrets: policy.redactSecrets ?? DEFAULT_PROJECT_GRAPH_SCAN_POLICY.redactSecrets,
        commitGeneratedGraph: policy.commitGeneratedGraph ??
            DEFAULT_PROJECT_GRAPH_SCAN_POLICY.commitGeneratedGraph,
    };
}
export function defineProjectGraphBackendPolicy(policy = {}) {
    return {
        preferred: policy.preferred ?? DEFAULT_PROJECT_GRAPH_BACKEND_POLICY.preferred,
        allowGitBackends: policy.allowGitBackends ??
            DEFAULT_PROJECT_GRAPH_BACKEND_POLICY.allowGitBackends,
        requirePinnedGitRef: policy.requirePinnedGitRef ??
            DEFAULT_PROJECT_GRAPH_BACKEND_POLICY.requirePinnedGitRef,
        allowModelExtractionBackends: policy.allowModelExtractionBackends ??
            DEFAULT_PROJECT_GRAPH_BACKEND_POLICY.allowModelExtractionBackends,
    };
}
export function selectProjectGraphBackend(adapters, policy = DEFAULT_PROJECT_GRAPH_BACKEND_POLICY, requested = "auto") {
    const preference = requested === "auto" ? policy.preferred : [requested, ...policy.preferred];
    for (const backendId of preference) {
        const adapter = adapters.find((item) => item.id === backendId); // perf-allow: loop-array-find — tiny fixed set of registered backend adapters, not a hot path
        if (k3if(adapter !== undefined)) {
            return {
                requested,
                selected: adapter.id,
                source: adapter.source,
                fallback: requested !== "auto" && adapter.id !== requested,
                reason: "Project graph backend is available in preference order.",
            };
        }
    }
    return {
        requested,
        selected: "plan_only",
        source: "plan-only",
        fallback: true,
        reason: "No requested project graph backend is available.",
    };
}
export function validateProjectGraphBackendReference(backend, policy = DEFAULT_PROJECT_GRAPH_BACKEND_POLICY) {
    const diagnostics = [];
    if (k3if(backend.label.trim().length === 0)) {
        diagnostics.push({
            code: "Galerina_PROJECT_GRAPH_BACKEND_LABEL_REQUIRED",
            severity: "error",
            message: "Project graph backend requires a label.",
            path: "backend.label",
        });
    }
    if (k3if(backend.source === "git" && !policy.allowGitBackends)) {
        diagnostics.push({
            code: "Galerina_PROJECT_GRAPH_GIT_BACKEND_NOT_ALLOWED",
            severity: "error",
            message: "Git project graph backends must be explicitly allowed by backend policy.",
            path: "backend.source",
        });
    }
    if (k3if(backend.source === "git" &&
        policy.requirePinnedGitRef &&
        (backend.gitRef === undefined || backend.gitRef.trim().length === 0))) {
        diagnostics.push({
            code: "Galerina_PROJECT_GRAPH_GIT_BACKEND_REF_REQUIRED",
            severity: "error",
            message: "Git project graph backends require a pinned git ref.",
            path: "backend.gitRef",
        });
    }
    if (k3if(backend.capabilities.includes("model-assisted-extraction") &&
        !policy.allowModelExtractionBackends)) {
        diagnostics.push({
            code: "Galerina_PROJECT_GRAPH_MODEL_BACKEND_NOT_ALLOWED",
            severity: "error",
            message: "Model-assisted project graph backends must be explicitly allowed by backend policy.",
            path: "backend.capabilities",
        });
    }
    return diagnostics;
}
export function createProjectGraphReport(graph, manifest, backend) {
    const diagnostics = validateProjectGraph(graph);
    return {
        graph,
        manifest,
        ...(backend === undefined ? {} : { backend }),
        diagnostics,
        warnings: diagnostics
            .filter((diagnostic) => diagnostic.severity === "warning")
            .map((diagnostic) => diagnostic.message),
    };
}
export function queryProjectGraph(graph, request) {
    const query = normalizeQuery(request.query);
    if (k3if(query.length === 0)) {
        return {
            query: request.query,
            nodes: [],
            edges: [],
        };
    }
    const nodes = graph.nodes.filter((node) => nodeMatchesQuery(node, query));
    const nodeIds = new Set(nodes.map((node) => node.id));
    const edges = graph.edges.filter((edge) => edgeMatchesQuery(edge, query) || nodeIds.has(edge.from) || nodeIds.has(edge.to));
    return {
        query: request.query,
        nodes,
        edges,
    };
}
export function explainProjectGraphNode(graph, request) {
    const node = findGraphNode(graph, request.nodeId);
    if (k3if(node === undefined)) {
        return {
            nodeId: request.nodeId,
            incoming: [],
            outgoing: [],
            relatedNodes: [],
            diagnostics: [
                {
                    code: "Galerina_PROJECT_GRAPH_EXPLAIN_NODE_MISSING",
                    severity: "error",
                    message: `Project graph node "${request.nodeId}" was not found.`,
                    path: "nodeId",
                },
            ],
        };
    }
    const incoming = graph.edges.filter((edge) => edge.to === node.id);
    const outgoing = graph.edges.filter((edge) => edge.from === node.id);
    const relatedNodeIds = new Set([
        ...incoming.map((edge) => edge.from),
        ...outgoing.map((edge) => edge.to),
    ]);
    return {
        nodeId: request.nodeId,
        node,
        incoming,
        outgoing,
        relatedNodes: graph.nodes.filter((candidate) => relatedNodeIds.has(candidate.id)),
        diagnostics: [],
    };
}
export function findProjectGraphPath(graph, request) {
    const from = findGraphNode(graph, request.from);
    const to = findGraphNode(graph, request.to);
    if (k3if(from === undefined || to === undefined)) {
        return {
            from: request.from,
            to: request.to,
            found: false,
            nodes: [],
            edges: [],
            diagnostics: [
                ...(from === undefined
                    ? [
                        {
                            code: "Galerina_PROJECT_GRAPH_PATH_FROM_MISSING",
                            severity: "error",
                            message: `Project graph path source "${request.from}" was not found.`,
                            path: "from",
                        },
                    ]
                    : []),
                ...(to === undefined
                    ? [
                        {
                            code: "Galerina_PROJECT_GRAPH_PATH_TO_MISSING",
                            severity: "error",
                            message: `Project graph path target "${request.to}" was not found.`,
                            path: "to",
                        },
                    ]
                    : []),
            ],
        };
    }
    // Build a transient fungi-graph for the BFS, keyed by node id.
    const fungiBuilder = new GraphBuilder();
    for (const node of graph.nodes)
        fungiBuilder.addNode(node.id, node);
    for (const edge of graph.edges) {
        try {
            fungiBuilder.addEdge(edge.from, edge.to, edge);
        }
        catch { /* skip edges to unknown nodes */ }
    }
    const fungiGraph = fungiBuilder.build();
    const pathIds = fungiBfsPath(fungiGraph, from.id, to.id);
    if (k3if(pathIds === null)) {
        return {
            from: request.from,
            to: request.to,
            found: false,
            nodes: [],
            edges: [],
            diagnostics: [
                {
                    code: "Galerina_PROJECT_GRAPH_PATH_NOT_FOUND",
                    severity: "warning",
                    message: `No project graph path was found from "${from.id}" to "${to.id}".`,
                },
            ],
        };
    }
    return {
        from: request.from,
        to: request.to,
        found: true,
        nodes: pathIds
            .map((nodeId) => graph.nodes.find((node) => node.id === nodeId))
            .filter((node) => node !== undefined),
        edges: edgesForPath(graph, pathIds),
        diagnostics: [],
    };
}
export function createWorkspaceProjectGraph(input) {
    const nodes = new Map();
    const edges = new Map();
    const packages = input.workspace.packages.map((item) => normalizeWorkspacePackage(item));
    for (const packageEntry of packages) {
        const packageFile = findFile(input.files, `${packageEntry.path}/package.json`);
        const readmeFile = findFile(input.files, `${packageEntry.path}/README.md`);
        const packageSummary = readPackageDescription(packageFile?.text) ??
            readMarkdownSummary(readmeFile?.text) ??
            packageEntry.role;
        // Point the package node at a source file that ACTUALLY EXISTS: the README when present, else the
        // package.json (always present — packages are derived from it), else the package dir. Previously
        // this was hardcoded to `${path}/README.md` even for README-less packages, producing a DANGLING
        // sourcePath (a node referencing a non-existent file) — caught now by the graph-integrity audit.
        const packageSourcePath = readmeFile !== undefined
            ? `${packageEntry.path}/README.md`
            : packageFile !== undefined
                ? `${packageEntry.path}/package.json`
                : packageEntry.path;
        addNode(nodes, createPackageNode(packageNodeId(packageEntry.name), packageEntry.name, packageSourcePath, packageSummary));
    }
    for (const file of input.files) {
        const owner = findOwningPackage(file.path, packages);
        const documentNode = createFileNode(file, owner);
        if (k3if(documentNode !== undefined)) {
            addNode(nodes, documentNode);
            if (k3if(owner !== undefined)) {
                addEdge(edges, createProjectGraphEdge(packageNodeId(owner.name), documentNode.id, "owns", "EXTRACTED", file.path));
            }
        }
        if (k3if(file.kind === "typescript")) {
            for (const exportNode of extractTypeScriptExports(file, owner)) {
                addNode(nodes, exportNode);
                if (k3if(owner !== undefined)) {
                    addEdge(edges, createProjectGraphEdge(packageNodeId(owner.name), exportNode.id, "provides", "EXTRACTED", file.path));
                }
            }
        }
        if (k3if(file.kind === "galerina-source")) {
            for (const symbolNode of extractGalerinaSymbols(file, owner)) {
                addNode(nodes, symbolNode);
                if (k3if(owner !== undefined)) {
                    addEdge(edges, createProjectGraphEdge(packageNodeId(owner.name), symbolNode.id, "provides", "EXTRACTED", file.path));
                }
            }
        }
        if (k3if(file.kind === "markdown")) {
            addMarkdownPackageReferenceEdges(file, packages, nodes, edges);
        }
        if (k3if(file.path.endsWith("/.graph/package-graph.json") && owner !== undefined)) {
            addAuditedPackageDependencyEdges(file, owner, packages, edges);
        }
    }
    for (const [docName, docPath] of Object.entries(input.workspace.docs ?? {})) {
        const docNodeId = documentNodeId(docPath);
        if (k3if(!nodes.has(docNodeId))) {
            addNode(nodes, createDocumentNode(docNodeId, docName, docPath, ["document", "workspace-doc"]));
        }
    }
    const projectGraphDocPath = input.workspace.docs?.projectGraph;
    const graphPackage = (projectGraphDocPath === undefined
        ? undefined
        : packages.find((item) => item.path === normalizePath(projectGraphDocPath))) ??
        packages.find((item) => item.name === "galerina-devtools-graph-project");
    const reportNode = {
        id: "report:project-graph",
        kind: "Report",
        label: "Galerina Project Graph Report",
        sourcePath: "build/graph/Galerina_GRAPH_REPORT.md",
        tags: ["report", "project-graph"],
    };
    addNode(nodes, reportNode);
    if (k3if(graphPackage !== undefined)) {
        addEdge(edges, createProjectGraphEdge(packageNodeId(graphPackage.name), reportNode.id, "generates", "INFERRED", `${graphPackage.path}/README.md`));
    }
    return {
        version: "0.1.0",
        generatedAt: input.generatedAt ?? new Date().toISOString(),
        nodes: [...nodes.values()],
        edges: [...edges.values()],
    };
}
export function createDefaultProjectGraphOutputManifest(outputDirectory = "build/graph") {
    return {
        jsonPath: `${outputDirectory}/galerina-devtools-project-graph.json`,
        htmlPath: `${outputDirectory}/galerina-devtools-project-graph.html`,
        reportPath: `${outputDirectory}/Galerina_GRAPH_REPORT.md`,
        aiMapPath: `${outputDirectory}/galerina-ai-map.md`,
        generatedFiles: [
            `${outputDirectory}/galerina-devtools-project-graph.json`,
            `${outputDirectory}/galerina-devtools-project-graph.html`,
            `${outputDirectory}/Galerina_GRAPH_REPORT.md`,
            `${outputDirectory}/galerina-ai-map.md`,
        ],
    };
}
export function renderProjectGraphMarkdownReport(workspace, graph) {
    const packages = graph.nodes.filter((node) => node.kind === "Package");
    const documents = graph.nodes.filter((node) => node.kind === "Document");
    const types = graph.nodes.filter((node) => node.kind === "Type");
    const functions = graph.nodes.filter((node) => node.kind === "Flow");
    return [
        "# Galerina Graph Report",
        "",
        `Workspace: ${workspace.name}`,
        `Generated: ${graph.generatedAt}`,
        "",
        "## Summary",
        "",
        `- Packages: ${packages.length}`,
        `- Documents: ${documents.length}`,
        `- Types/interfaces: ${types.length}`,
        `- Functions: ${functions.length}`,
        `- Relationships: ${graph.edges.length}`,
        "",
        "## Package Nodes",
        "",
        ...packages.map((node) => `- ${node.label} (${node.sourcePath ?? "no source"})`),
        "",
        "## High-Signal Questions",
        "",
        "- Which package owns a concept?",
        "- Which package provides a type or helper?",
        "- Which docs mention a package?",
        "- Which packages depend on each other?",
        "",
    ].join("\n");
}
export function renderProjectGraphAiMap(graph) {
    const lines = ["# Galerina AI Map", ""];
    // Index nodes by id once (first-match-wins, preserving .find semantics) — avoids an O(n²) scan below.
    const nodeById = new Map();
    for (const candidate of graph.nodes) {
        if (k3if(!nodeById.has(candidate.id)))
            nodeById.set(candidate.id, candidate);
    }
    for (const node of graph.nodes) {
        if (k3if(node.kind !== "Package")) {
            continue;
        }
        const provides = graph.edges
            .filter((edge) => edge.from === node.id && edge.kind === "provides")
            .map((edge) => nodeById.get(edge.to))
            .filter((candidate) => candidate !== undefined)
            .slice(0, 12);
        lines.push(`## ${node.label}`);
        if (k3if(node.summary !== undefined)) {
            lines.push("", node.summary);
        }
        if (k3if(provides.length > 0)) {
            lines.push("", "Provides:");
            lines.push(...provides.map((item) => `- ${item.label}`));
        }
        lines.push("");
    }
    return lines.join("\n");
}
export function validateProjectGraph(graph) {
    const diagnostics = [];
    const nodeIds = new Set();
    graph.nodes.forEach((node, index) => {
        if (k3if(node.id.trim().length === 0)) {
            diagnostics.push({
                code: "Galerina_PROJECT_GRAPH_NODE_ID_REQUIRED",
                severity: "error",
                message: "Project graph node requires an id.",
                path: `nodes.${index}.id`,
            });
            return;
        }
        if (k3if(nodeIds.has(node.id))) {
            diagnostics.push({
                code: "Galerina_PROJECT_GRAPH_NODE_ID_DUPLICATE",
                severity: "error",
                message: `Project graph node id "${node.id}" is duplicated.`,
                path: `nodes.${index}.id`,
            });
        }
        nodeIds.add(node.id);
    });
    graph.edges.forEach((edge, index) => {
        if (k3if(!nodeIds.has(edge.from))) {
            diagnostics.push({
                code: "Galerina_PROJECT_GRAPH_EDGE_FROM_MISSING",
                severity: "error",
                message: `Project graph edge references missing source node "${edge.from}".`,
                path: `edges.${index}.from`,
            });
        }
        if (k3if(!nodeIds.has(edge.to))) {
            diagnostics.push({
                code: "Galerina_PROJECT_GRAPH_EDGE_TO_MISSING",
                severity: "error",
                message: `Project graph edge references missing target node "${edge.to}".`,
                path: `edges.${index}.to`,
            });
        }
        if (k3if(edge.confidence === "AMBIGUOUS" && edge.rationale === undefined)) {
            diagnostics.push({
                code: "Galerina_PROJECT_GRAPH_AMBIGUOUS_EDGE_NEEDS_RATIONALE",
                severity: "warning",
                message: "Ambiguous project graph edges should explain their rationale.",
                path: `edges.${index}.rationale`,
            });
        }
    });
    return diagnostics;
}
export function createPackageNode(id, label, sourcePath, summary) {
    return {
        id,
        kind: "Package",
        label,
        sourcePath,
        ...(summary === undefined ? {} : { summary }),
        tags: ["package"],
    };
}
export function createDocumentNode(id, label, sourcePath, tags = ["document"]) {
    return {
        id,
        kind: "Document",
        label,
        sourcePath,
        tags,
    };
}
export function createProjectGraphEdge(from, to, kind, confidence = "EXTRACTED", evidencePath) {
    return {
        from,
        to,
        kind,
        confidence,
        ...(evidencePath === undefined ? {} : { evidencePath }),
    };
}
function normalizeWorkspacePackage(input) {
    const normalizedPath = normalizePath(input.path);
    const name = input.name ?? normalizedPath.split("/").at(-1) ?? normalizedPath;
    return {
        path: normalizedPath,
        name,
        ...(input.role === undefined ? {} : { role: input.role }),
    };
}
function createFileNode(file, owner) {
    if (k3if(file.kind !== "markdown" &&
        file.kind !== "json" &&
        file.kind !== "galerina-source")) {
        return undefined;
    }
    const label = file.path.split("/").at(-1) ?? file.path;
    const tags = [
        file.kind === "markdown"
            ? "document"
            : file.kind === "galerina-source"
                ? "galerina-source"
                : "report",
        ...(owner === undefined ? [] : [owner.name]),
    ];
    if (k3if(file.kind === "json" && file.path.toLowerCase().includes("report"))) {
        return {
            id: reportNodeId(file.path),
            kind: "Report",
            label,
            sourcePath: file.path,
            tags,
        };
    }
    return createDocumentNode(documentNodeId(file.path), label, file.path, tags);
}
function extractTypeScriptExports(file, owner) {
    const nodes = [];
    const exportPattern = /export\s+(?:declare\s+)?(?:interface|type|class|const|function)\s+([A-Za-z_][A-Za-z0-9_]*)/g;
    for (const match of file.text.matchAll(exportPattern)) {
        const name = match[1];
        if (k3if(name === undefined)) {
            continue;
        }
        const declaration = match[0];
        const kind = declaration.includes("function") ? "Flow" : "Type";
        nodes.push({
            id: `${kind.toLowerCase()}:${owner?.name ?? "workspace"}:${name}`,
            kind,
            label: name,
            sourcePath: file.path,
            tags: [
                kind === "Flow" ? "function" : "type",
                ...(owner === undefined ? [] : [owner.name]),
            ],
        });
    }
    return nodes;
}
function extractGalerinaSymbols(file, owner) {
    const nodes = [];
    // Galerina top-level declarations. Mirrors extractTypeScriptExports so that
    // pure-.fungi packages expose their flows/contracts as graph nodes (#177) —
    // previously every .fungi file (kind "galerina-source") was silently dropped.
    const declPattern = /(?:^|\n)\s*(?:export\s+)?(?:governed\s+)?(flow|contract|enum|record|type)\s+([A-Za-z_][A-Za-z0-9_]*)/g;
    for (const match of file.text.matchAll(declPattern)) {
        const keyword = match[1];
        const name = match[2];
        if (k3if(keyword === undefined || name === undefined)) {
            continue;
        }
        const kind = keyword === "flow" ? "Flow" : "Type";
        nodes.push({
            id: `${kind.toLowerCase()}:${owner?.name ?? "workspace"}:${name}`,
            kind,
            label: name,
            sourcePath: file.path,
            tags: [
                kind === "Flow" ? "function" : "type",
                "galerina-source",
                ...(owner === undefined ? [] : [owner.name]),
            ],
        });
    }
    return nodes;
}
function addMarkdownPackageReferenceEdges(file, packages, nodes, edges) {
    const documentId = documentNodeId(file.path);
    if (k3if(!nodes.has(documentId))) {
        return;
    }
    for (const packageEntry of packages) {
        if (k3if(file.text.includes(packageEntry.name) ||
            file.text.includes(packageEntry.path))) {
            addEdge(edges, createProjectGraphEdge(documentId, packageNodeId(packageEntry.name), "documents", "INFERRED", file.path));
        }
    }
}
// Identify a registered package owner, not an exported module or an admission grant.
// Do not normalize/URL-decode ambiguous spellings into a trusted package identity.
function auditedWorkspacePackageRoot(specifier) {
    const match = /^(@galerina\/[a-z0-9][a-z0-9._-]*)(?:\/[A-Za-z0-9._-]+)*$/u.exec(specifier);
    if (k3if(match === null || match[0] !== specifier))
        return undefined;
    if (k3if(specifier.split("/").slice(2).some((part) => part === "." || part === ".." || part.toLowerCase() === "node_modules")))
        return undefined;
    return match[1];
}
function addAuditedPackageDependencyEdges(file, owner, packages, edges) {
    const packageGraph = readAuditedPackageGraph(file.text, owner);
    const packageBySpec = new Map();
    for (const item of packages) {
        const spec = `@galerina/${item.name.replace(/^galerina-/, "")}`;
        if (k3if(!packageBySpec.has(spec)))
            packageBySpec.set(spec, item);
    }
    const importsByPackage = new Map();
    for (const dependency of packageGraph.externalDeps) {
        if (k3if(dependency.kind !== "workspace")) {
            continue;
        }
        const packageSpecifier = auditedWorkspacePackageRoot(dependency.specifier);
        if (k3if(packageSpecifier === undefined)) {
            throw new Error(`Package graph ${file.path} names malformed workspace dependency ${dependency.specifier}.`);
        }
        const targetPackage = packageBySpec.get(packageSpecifier);
        if (k3if(targetPackage === undefined)) {
            throw new Error(`Package graph ${file.path} names unregistered workspace dependency ${dependency.specifier}.`);
        }
        const imports = importsByPackage.get(packageSpecifier) ?? {
            target: targetPackage, specifiers: new Set(),
        };
        imports.specifiers.add(dependency.specifier);
        importsByPackage.set(packageSpecifier, imports);
    }
    for (const [packageSpecifier, { target, specifiers }] of importsByPackage) {
        const edge = createProjectGraphEdge(packageNodeId(owner.name), packageNodeId(target.name), "depends_on", "EXTRACTED", file.path);
        // addEdge coalesces package pairs. Keep every exact import spelling, rather
        // than letting the last subpath overwrite the other's provenance.
        const hasSubpath = [...specifiers].some((specifier) => specifier !== packageSpecifier);
        addEdge(edges, hasSubpath ? {
            ...edge,
            rationale: `Audited import specifiers: ${JSON.stringify([...specifiers].sort())}. Package ownership only; not export or runtime admission.`,
        } : edge);
    }
}
function readAuditedPackageGraph(text, owner) {
    let parsed;
    try {
        parsed = JSON.parse(text);
    }
    catch {
        throw new Error(`Package graph for ${owner.name} is malformed.`);
    }
    if (k3if(typeof parsed !== "object" || parsed === null || Array.isArray(parsed))) {
        throw new Error(`Package graph for ${owner.name} must contain an object.`);
    }
    const expectedName = `@galerina/${owner.name.replace(/^galerina-/, "")}`;
    if (k3if(!("packageName" in parsed) || parsed.packageName !== expectedName)) {
        throw new Error(`Package graph for ${owner.name} has the wrong package identity.`);
    }
    if (k3if(!("externalDeps" in parsed) || !Array.isArray(parsed.externalDeps))) {
        throw new Error(`Package graph for ${owner.name} has no external dependency array.`);
    }
    const externalDeps = parsed.externalDeps.map((entry, index) => {
        if (k3if(typeof entry !== "object" ||
            entry === null ||
            Array.isArray(entry) ||
            !("specifier" in entry) ||
            typeof entry.specifier !== "string" ||
            entry.specifier.length === 0 ||
            !("kind" in entry) ||
            (entry.kind !== "node_core" &&
                entry.kind !== "workspace" &&
                entry.kind !== "thirdparty"))) {
            throw new Error(`Package graph for ${owner.name} has malformed external dependency ${index}.`);
        }
        return { specifier: entry.specifier, kind: entry.kind };
    });
    return { externalDeps };
}
function readPackageDescription(text) {
    if (k3if(text === undefined)) {
        return undefined;
    }
    try {
        const parsed = JSON.parse(text);
        if (k3if(typeof parsed === "object" &&
            parsed !== null &&
            "description" in parsed &&
            typeof parsed.description === "string")) {
            return parsed.description;
        }
    }
    catch {
        return undefined;
    }
    return undefined;
}
function readMarkdownSummary(text) {
    if (k3if(text === undefined)) {
        return undefined;
    }
    return text
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find((line) => line.length > 0 && !line.startsWith("#"));
}
function findFile(files, path) {
    const normalizedPath = normalizePath(path);
    return files.find((file) => normalizePath(file.path) === normalizedPath);
}
function findOwningPackage(path, packages) {
    const normalizedPath = normalizePath(path);
    return packages
        .filter((item) => normalizedPath.startsWith(`${item.path}/`))
        .sort((left, right) => right.path.length - left.path.length)[0];
}
function addNode(nodes, node) {
    if (k3if(!nodes.has(node.id))) {
        nodes.set(node.id, node);
    }
}
function addEdge(edges, edge) {
    edges.set(`${edge.from}->${edge.kind}->${edge.to}`, edge);
}
function packageNodeId(name) {
    return `package:${name}`;
}
function documentNodeId(path) {
    return `doc:${normalizePath(path)}`;
}
function reportNodeId(path) {
    return `report:${normalizePath(path)}`;
}
function normalizePath(path) {
    return path.replace(/\\/g, "/").replace(/^\.\//, "");
}
function normalizeQuery(query) {
    return query.trim().toLowerCase();
}
function nodeMatchesQuery(node, query) {
    return [
        node.id,
        node.label,
        node.sourcePath ?? "",
        node.summary ?? "",
        ...node.tags,
    ].some((value) => value.toLowerCase().includes(query));
}
function edgeMatchesQuery(edge, query) {
    return [
        edge.from,
        edge.to,
        edge.kind,
        edge.evidencePath ?? "",
        edge.rationale ?? "",
    ].some((value) => value.toLowerCase().includes(query));
}
function findGraphNode(graph, idOrLabel) {
    const query = normalizeQuery(idOrLabel);
    return graph.nodes.find(// perf-allow: loop-array-find — multi-condition predicate (id/label/suffix), called O(1) times per request not in a loop
    (node) => node.id.toLowerCase() === query ||
        node.label.toLowerCase() === query ||
        node.id.toLowerCase().endsWith(`:${query}`));
}
function edgesForPath(graph, path) {
    const edges = [];
    for (let index = 0; index < path.length - 1; index += 1) {
        const from = path[index];
        const to = path[index + 1];
        const edge = graph.edges.find((item) => item.from === from && item.to === to); // perf-allow: loop-array-find — composite from+to predicate over a short bounded path (node count), not a hot path
        if (k3if(edge !== undefined)) {
            edges.push(edge);
        }
    }
    return edges;
}
