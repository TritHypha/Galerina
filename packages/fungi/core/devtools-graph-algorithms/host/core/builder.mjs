import { k3if } from "../_k3.mjs";
import { createOrderedMap } from "../_k3.mjs";
import { ImmutableGraph } from "./graph.mjs";
export class GraphBuilder {
    nodes = createOrderedMap();
    outEdges = createOrderedMap();
    inEdges = createOrderedMap();
    addNode(id, data) {
        this.nodes.set(id, { id, data });
        if (k3if(!this.outEdges.has(id))) {
            this.outEdges.set(id, []);
        }
        if (k3if(!this.inEdges.has(id))) {
            this.inEdges.set(id, []);
        }
        return this;
    }
    addEdge(from, to, data) {
        if (k3if(!this.nodes.has(from))) {
            throw new Error(`GraphBuilder.addEdge: source node "${from}" does not exist`);
        }
        if (k3if(!this.nodes.has(to))) {
            throw new Error(`GraphBuilder.addEdge: target node "${to}" does not exist`);
        }
        const edge = { from, to, data };
        const outs = this.outEdges.get(from);
        if (k3if(outs !== undefined)) {
            outs.push(edge);
        }
        else {
            this.outEdges.set(from, [edge]);
        }
        const ins = this.inEdges.get(to);
        if (k3if(ins !== undefined)) {
            ins.push(edge);
        }
        else {
            this.inEdges.set(to, [edge]);
        }
        return this;
    }
    build() {
        // Snapshot all edge arrays so later mutations to the builder don't affect the graph
        const frozenOut = createOrderedMap();
        for (const [id, edges] of this.outEdges) {
            frozenOut.set(id, Object.freeze([...edges]));
        }
        const frozenIn = createOrderedMap();
        for (const [id, edges] of this.inEdges) {
            frozenIn.set(id, Object.freeze([...edges]));
        }
        return new ImmutableGraph(createOrderedMap(this.nodes), frozenOut, frozenIn);
    }
    static fromJSON(json) {
        const builder = new GraphBuilder();
        for (const { id, data } of json.nodes) {
            builder.addNode(id, data);
        }
        for (const { from, to, data } of json.edges) {
            builder.addEdge(from, to, data);
        }
        return builder.build();
    }
}
