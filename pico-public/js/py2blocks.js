// Code → Blocks is deliberately conservative: retain imports, names and call order.
// Native toolbox blocks prepare their own tools. Imported Python keeps its original
// bindings; guessing new Pin/ADC objects can change channel numbers and scope.
let uid = 0;
const id = () => 'p2b' + (++uid);
const raw = code => ({ type: 'py_raw', id: id(), fields: { CODE: code }, ...(code.includes('\n') ? { collapsed: true, editable: false } : {}) });
const expression = text => {
    const t = text.trim();
    if (/^-?(?:0|[1-9]\d*)$/.test(t) && Number.isSafeInteger(Number(t)) && !Object.is(Number(t), -0)) return { type: 'math_number', id: id(), fields: { NUM: Number(t) } };
    if (t === 'True' || t === 'False') return { type: 'logic_boolean', id: id(), fields: { BOOL: t === 'True' ? 'TRUE' : 'FALSE' } };
    return { type: 'py_expr', id: id(), fields: { EXPR: t } };
};
const condition = text => ({ type: 'py_expr', id: id(), fields: { EXPR: text.trim() } });
function chain(blocks) {
    const list = blocks.filter(Boolean);
    for (let i = list.length - 2; i >= 0; i--) list[i].next = { block: list[i + 1] };
    return list[0] || null;
}
function codePart(line) {
    let quote = null;
    for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (quote) { if (c === '\\') i++; else if (c === quote) quote = null; }
        else if (c === '"' || c === "'") quote = c;
        else if (c === '#') return line.slice(0, i).trimEnd();
    }
    return line;
}
function parseLines(source) {
    const lines = source.split('\n'), roots = [], stack = [];
    let depth = 0, pending = null;
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (!pending && (!line.trim() || /^\s*#/.test(line))) continue;
        if (!pending) pending = { start: i, indent: line.length - line.trimStart().length, children: [] };
        const t = codePart(line);
        let quote = null;
        for (let k = 0; k < t.length; k++) {
            const c = t[k];
            if (quote) { if (c === '\\') k++; else if (c === quote) quote = null; }
            else if (c === '"' || c === "'") quote = c;
            else if ('([{'.includes(c)) depth++;
            else if (')]}'.includes(c)) depth--;
        }
        if (depth !== 0 || /\\\s*$/.test(t)) continue;
        const node = pending; pending = null;
        node.end = i + 1;
        node.text = lines.slice(node.start, node.end).join('\n').slice(node.indent);
        while (stack.length && node.indent <= stack.at(-1).indent) stack.pop();
        (stack.length ? stack.at(-1).children : roots).push(node);
        if (/:\s*$/.test(t)) stack.push(node);
    }
    if (pending || depth !== 0) throw new Error('incomplete Python');
    const finish = nodes => nodes.forEach(n => {
        finish(n.children);
        n.end = n.children.at(-1)?.end ?? n.end;
        // Only dedent whitespace outside literals (multiline strings use the whole-source fallback).
        n.source = lines.slice(n.start, n.end).map(l => l.slice(Math.min(n.indent, l.length - l.trimStart().length))).join('\n');
    });
    finish(roots);
    return roots;
}
function convert(nodes) {
    const result = [];
    for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i], t = codePart(n.text).trim();
        let m;
        // Multiline statements and non-loop compound statements retain their whole source.
        // In particular, never walk into a function/class and lift its local setup outside.
        if (n.text.includes('\n')) { result.push(raw(n.source)); continue; }
        if (n.children.length || /:$/.test(t)) {
            if ((m = t.match(/^if\s+(.+):$/))) {
                const b = { type: 'controls_if', id: id(), extraState: {}, inputs: { IF0: { block: condition(m[1]) }, DO0: { block: convert(n.children) } } };
                let k = 0;
                while (i + 1 < nodes.length) {
                    const next = nodes[i + 1], head = codePart(next.text).trim();
                    if (!next.text.includes('\n') && (m = head.match(/^elif\s+(.+):$/))) {
                        i++; k++; b.extraState.elseIfCount = k;
                        b.inputs['IF' + k] = { block: condition(m[1]) }; b.inputs['DO' + k] = { block: convert(next.children) };
                    } else if (head === 'else:') {
                        i++; b.extraState.hasElse = true; b.inputs.ELSE = { block: convert(next.children) }; break;
                    } else break;
                }
                result.push(b); continue;
            }
            // Loop-else must remain adjacent to its loop and preserve break semantics.
            if (/^(while|for)\s/.test(t) && codePart(nodes[i + 1]?.text || '').trim() === 'else:') {
                result.push(raw(n.source + '\n' + nodes[++i].source)); continue;
            }
            if ((m = t.match(/^while\s+(.+):$/))) {
                result.push({ type: 'controls_whileUntil', id: id(), fields: { MODE: 'WHILE' }, inputs: { BOOL: { block: condition(m[1]) }, DO: { block: convert(n.children) } } }); continue;
            }
            if ((m = t.match(/^for\s+([A-Za-z_]\w*)\s+in\s+(.+):$/))) {
                result.push({ type: 'py_for', id: id(), fields: { VAR: m[1], ITER: m[2] }, inputs: { DO: { block: convert(n.children) } } }); continue;
            }
            result.push(raw(n.source)); continue;
        }
        if ((m = t.match(/^from\s+([.\w]+)\s+import\s+(.+)$/))) {
            result.push({ type: 'py_import', id: id(), fields: { MODE: 'FROM', MODULE: m[1], NAMES: m[2] } }); continue;
        }
        if ((m = t.match(/^import\s+([\w., ]+)$/))) {
            result.push({ type: 'py_import', id: id(), fields: { MODE: 'IMPORT', MODULE: m[1], NAMES: '' } }); continue;
        }
        // Multiple statements/inline compound statements stay intact. A semicolon in a
        // quoted literal also takes this harmless conservative path.
        if (!t.includes(';') && (m = t.match(/^([A-Za-z_]\w*)\s*(=|\+=|-=|\*=|\/=)\s*(.+)$/)) && !/^=/.test(m[3])) {
            result.push({ type: 'py_assign', id: id(), fields: { NAME: m[1], OP: m[2] }, inputs: { VALUE: { block: expression(m[3]) } } }); continue;
        }
        if (!t.includes(';') && (m = t.match(/^([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*)\((.*)\)$/))) {
            result.push({ type: 'py_call', id: id(), fields: { CALL: m[1] }, inputs: m[2].trim() ? { ARGS: { block: expression(m[2]) } } : {} }); continue;
        }
        result.push(raw(n.source));
    }
    return chain(result);
}
export function pythonToBlocks(code) {
    uid = 0;
    const source = String(code).replace(/\r\n?/g, '\n');
    let top, preserved = false;
    // These constructs need a full Python parser to reindent safely. A single source
    // block keeps literal content and unusual indentation byte-for-byte intact.
    if (/\t|'''|"""|\\\n/.test(source)) { top = source.trim() ? raw(source) : null; preserved = true; }
    else {
        try { top = convert(parseLines(source)); }
        catch { top = source.trim() ? raw(source) : null; preserved = true; }
    }
    const stats = { blocks: 0, raw: 0, imports: 0, preserved };
    const count = b => {
        if (!b) return;
        stats.blocks++;
        if (b.type === 'py_raw' || b.type === 'py_expr') stats.raw++;
        if (b.type === 'py_import') stats.imports++;
        if (b.inputs) Object.values(b.inputs).forEach(v => count(v.block));
        count(b.next?.block);
    };
    count(top);
    return { json: { blocks: { languageVersion: 0, blocks: top ? [{ ...top, x: 20, y: 20 }] : [] } }, stats };
}
