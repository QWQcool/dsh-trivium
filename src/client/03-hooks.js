    const emptyDocumentForm=()=>({sourceId:'',content:'',factId:'',quote:'',document:null,data:null,query:'',search:null,reference:null,busy:false,error:'',note:''});
    const emptyDirectoryImport=()=>({dir:'',preview:null,result:null,busy:false,error:''});
    const emptyTaskChanges=()=>({entityId:'',focus:'',resume:null,choices:[],result:null,busy:false,error:'',note:'',checkpoints:null});
    const emptySourceSearch=()=>({loaded:false,documents:[],next:null,picked:[],query:'',result:null,busy:false,error:''});

    /** Map the endpoint's error codes onto the same wording the card uses. */
    const entitySearchFailure = (err) => {
      const code = err?.code || "";
      if (!code) return err?.message;
      if (code === "WORKSPACE_NOT_OPEN") return L.entitySearchWorkspaceNotOpen;
      if (code === "ENTITY_SEARCH_WORKSPACE_REQUIRED") return L.workspaceUnavailable;
      if (code === "ENTITY_SEARCH_INVALID") return L.entitySearchInvalid;
      if (code === "ENTITY_SEARCH_ENTITY_NOT_FOUND") return L.entitySearchNotFound;
      if (code === "ENTITY_SEARCH_NAME_NOT_FOUND") return L.entitySearchNameNotFound;
      if (code === "ENTITY_SEARCH_NAME_AMBIGUOUS") return L.entitySearchNameAmbiguous;
      if (code === "ENTITY_SEARCH_ENTITY_UNAVAILABLE") return L.entitySearchUnavailable;
      if (/^ENTITY_SEARCH_(SCOPE|SOURCE|EMBEDDING)_CHANGED$/.test(code)) return L.entitySearchConflict;
      if (code === "ENTITY_SEARCH_WORK_LIMIT") return L.entitySearchBudget;
      if (code === "ENTITY_SEARCH_TIMEOUT" || code === "ENTITY_SEARCH_CANCELLED") return L.entitySearchTimeout;
      if (code === "ENTITY_SEARCH_RESPONSE_TOO_LARGE") return L.entitySearchTooLarge;
      if (code === "ENTITY_SEARCH_REVISION_INVALID") return L.readRevisionInvalid;
      if (code === "READ_BUSY" || code === "ENTITY_SEARCH_BUSY") return L.entitySearchBusy;
      if (code === "SNAPSHOT_NOT_FOUND") return L.readNoSnapshot;
      if (/^ENTITY_SEARCH_/.test(code)) return L.entitySearchFailed;
      return err?.message;
    };

    // The host loads one factory. Each panel owns its hooks and request
    // sequence here, including invalidation when the workspace changes.
    function useEntitySearch(currentCwd, workspacePath) {
      /*
       * Entity-scoped search is a separate explicit entry, not a fourth `kind`
       * of the fixed queries: it may call the embedding provider, returns two
       * candidate channels with incomparable scores, and has its own error set.
       */
      const [esEntityId, setEsEntityId] = react.useState("");
      const [esEntityName, setEsEntityName] = react.useState("");
      const [esQuery, setEsQuery] = react.useState("");
      const [esLimit, setEsLimit] = react.useState("5");
      const [esSemantic, setEsSemantic] = react.useState(false);
      const [esPackTokens, setEsPackTokens] = react.useState('0');
      const [esSource, setEsSource] = react.useState("live");
      const [esSnapshotId, setEsSnapshotId] = react.useState("");
      const [esResult, setEsResult] = react.useState(null);
      const [esError, setEsError] = react.useState(null);
      const [esBusy, setEsBusy] = react.useState(false);
      const esSeq = react.useRef(0);

      const clearEntitySearch = () => {
        esSeq.current += 1;
        setEsResult(null);
        setEsError(null);
        setEsBusy(false);
      };

      const entitySelector = () => {
        const entityName = esEntityName.trim();
        if (entityName) return entityName.length <= 160 ? { entityName } : null;
        const entityId = Number(esEntityId);
        return Number.isSafeInteger(entityId) && entityId > 0 ? { entityId } : null;
      };

      const runEntitySearch = async () => {
        const cwd = currentCwd();
        const selector = entitySelector();
        const limit = Number(esLimit);
        if (!cwd || !selector) return;
        if (!esQuery.trim() || !Number.isSafeInteger(limit) || limit < 1 || limit > 20) return;
        if (!Number.isSafeInteger(Number(esPackTokens)) || Number(esPackTokens) < 0 || Number(esPackTokens) > 2000) return;
        const seq = ++esSeq.current;
        setEsBusy(true);
        setEsError(null);
        setEsResult(null);
        // Only endpoint fields; snapshotId is part of the same body and stripped server-side.
        const body = { ...selector, query: esQuery.trim(), limit, semantic: esSemantic };
        if (Number(esPackTokens) > 0) body.packTokens = Number(esPackTokens);
        if (esSource === "snapshot") body.snapshotId = esSnapshotId.trim() || "latest";
        try {
          const result = await api(workspacePath("/api/dsh-trivium/entity-search", cwd), {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
          });
          if (seq !== esSeq.current || currentCwd() !== cwd) return;
          setEsResult(result);
        } catch (err) {
          if (seq === esSeq.current && currentCwd() === cwd) {
            setEsError({ code: err.code, status: err.status, message: String(err.message || err),
              choices: Array.isArray(err.body?.choices) ? err.body.choices : [], choiceCount: err.body?.choiceCount });
          }
        } finally {
          if (seq === esSeq.current) setEsBusy(false);
        }
      };

      const entitySearchCard = () => {
        const input = (value, setter, extra = {}) => jsx("input", {
          value, disabled: esBusy, style: ui.input, ...extra,
          onChange: (e) => { clearEntitySearch(); setter(e.target.value); },
        });
        const select = (value, setter, options) => jsx("select", {
          value, disabled: esBusy, style: ui.input,
          onChange: (e) => { clearEntitySearch(); setter(e.target.value); },
          children: options.map(([key, label]) => jsx("option", { value: key, style: ui.option, children: label }, key)),
        });
        const limit = Number(esLimit);
        const ready = !!entitySelector() && esQuery.trim() !== ""
          && Number.isSafeInteger(limit) && limit >= 1 && limit <= 20
          && Number.isSafeInteger(Number(esPackTokens)) && Number(esPackTokens) >= 0 && Number(esPackTokens) <= 2000;
        const result = esResult;
        /*
         * Two channels, never merged: each carries its own truncation flag and
         * score scale. A single "best" list would imply a comparison the backend
         * does not make and a confidence it does not assess.
         */
        const semantic = result?.channels?.semantic;
        let semanticNote = null;
        if (semantic && semantic.status !== "ran") {
          if (result.degraded) semanticNote = t("entitySearchDegraded", { reason: semantic.reason || semantic.status });
          else if (semantic.status === "not_requested") semanticNote = L.entitySearchSemanticOff;
          else if (semantic.status === "skipped") semanticNote = L.entitySearchSemanticSkipped;
          else semanticNote = t("entitySearchSemanticStatus", { status: semantic.status });
        }
        const candidates = (rows, label, truncated) => {
          const list = rows || [];
          return jsxs("div", { style: { display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }, children: [
            jsxs("div", { style: { display: "flex", gap: 8, alignItems: "center", justifyContent: "space-between" }, children: [
              jsx("strong", { style: { fontSize: 13 }, children: label + " · " + list.length }),
              truncated ? jsx("span", { style: { ...ui.hint, fontSize: 12 }, children: L.entitySearchTruncated }) : null,
            ] }),
            !list.length
              ? jsx("div", { style: ui.hint, children: L.entitySearchChannelEmpty })
              : jsx("div", {
                  style: { display: "flex", flexDirection: "column", gap: 8, maxHeight: 260, overflowY: "auto", minWidth: 0 },
                  children: list.map((row) => jsxs("div", {
                    style: { border: "1px solid var(--tvt-line, currentColor)", borderRadius: 8, padding: 10, overflowWrap: "anywhere" },
                    children: [
                      jsx("div", { style: { fontWeight: 600, fontSize: 13 }, children: "#" + row.id + " · " + (row.name || row.type) }),
                      jsx("div", { style: { ...ui.hint, fontSize: 12 }, children: [row.type, row.scoreKind, t("entitySearchScoreValue", { score: Number(row.score).toFixed(4) }), row.review].filter(Boolean).join(" · ") }),
                      row.text ? jsx("div", { style: { fontSize: 13, whiteSpace: "pre-wrap", marginTop: 4 }, children: row.text }) : null,
                      row.until ? jsx("div", { style: ui.hint, children: "until · " + row.until }) : null,
                      row.path && row.path.edges && row.path.edges.length
                        ? jsx("div", { style: { ...ui.hint, marginTop: 4 }, children: row.path.edges.map((edge) => "#" + edge.from + " —" + edge.label + "→ #" + edge.to).join(" ; ") })
                        : null,
                    ],
                  }, row.id)) }),
          ] });
        };
        return jsxs("section", {
          style: { ...ui.card, minWidth: 0 },
          children: [
            jsxs("div", { style: { display: "flex", gap: 10, alignItems: "center", justifyContent: "space-between" }, children: [
              jsx("div", { style: ui.cardTitle, children: L.entitySearchTitle }),
              jsx("span", { style: { ...ui.hint, fontSize: 12 }, children: L.readOnly }),
            ] }),
            jsx("p", { style: { ...ui.hint, margin: 0 }, children: L.entitySearchHint }),
            jsxs("div", { style: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 180px), 1fr))", gap: 10 }, children: [
              labeledInput(L.entitySearchEntityId, input(esEntityId, id => { setEsEntityId(id); setEsEntityName(""); }, { type: "number", min: 1, step: 1, placeholder: "42" })),
              labeledInput(L.entitySearchEntityName, input(esEntityName, name => { setEsEntityName(name); setEsEntityId(""); }, { maxLength: 160 })),
              labeledInput(L.entitySearchLimit, input(esLimit, setEsLimit, { type: "number", min: 1, max: 20, step: 1 })),
            ] }),
            labeledInput(L.entitySearchQuery, input(esQuery, setEsQuery, { placeholder: L.entitySearchQueryPh })),
            labeledInput(L.memoryPackBudget, input(esPackTokens, setEsPackTokens, { type: 'number', min: 0, max: 2000, step: 1 })),
            jsxs("label", { style: ui.switch, children: [
              jsx("input", {
                type: "checkbox", checked: esSemantic, disabled: esBusy,
                onChange: (e) => { clearEntitySearch(); setEsSemantic(e.target.checked); },
              }),
              jsx("span", { children: L.entitySearchSemantic }),
            ] }),
            jsx("div", { style: { ...ui.hint, paddingLeft: 22 }, children: L.entitySearchSemanticHint }),
            jsxs("div", { style: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 180px), 1fr))", gap: 10 }, children: [
              labeledInput(L.readSource, select(esSource, setEsSource, [["live", L.readLive], ["snapshot", L.readSnapshot]])),
              esSource === "snapshot" ? labeledInput(L.readSnapshotId, input(esSnapshotId, setEsSnapshotId)) : null,
            ] }),
            esSource === "snapshot" ? jsx("div", { style: ui.hint, children: L.entitySearchSnapshotHint }) : null,
            jsx(Button, {
              variant: "primary", size: "sm",
              disabled: esBusy || !currentCwd() || !ready,
              title: ready ? undefined : L.entitySearchInvalid,
              onClick: runEntitySearch,
              children: esBusy ? L.entitySearchRunning : L.entitySearchRun,
            }),
            esError ? jsxs("div", { style: ui.error, role: "alert", children: [
              jsx("div", { children: entitySearchFailure(esError) }),
              jsx("code", { style: { fontSize: 12, overflowWrap: "anywhere" }, children: [esError.status, esError.code].filter(Boolean).join(" · ") }),
              esError.choiceCount > esError.choices.length ? jsx("div", { children: t("entitySearchMoreChoices", { count: esError.choiceCount, shown: esError.choices.length }) }) : null,
              ...esError.choices.map(choice => jsx(Button, { variant: "outline", size: "sm", onClick: () => {
                clearEntitySearch(); setEsEntityName(""); setEsEntityId(String(choice.id));
              }, children: `#${choice.id} · ${choice.name}` }, choice.id)),
            ] }) : null,
            result ? jsxs("div", { style: { display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }, children: [
              jsxs("div", { style: { ...ui.hint, paddingTop: 8, borderTop: "1px solid var(--tvt-line, currentColor)", overflowWrap: "anywhere" }, children: [
                jsx("strong", { children: result.source + " · " + (result.scope?.name || ("#" + result.entityId)) }),
                jsx("div", { children: (result.timeBasis === "snapshot-capture" ? L.readCapturedAt : L.readAsOf) + " · " + result.asOf }),
                result.snapshotId ? jsx("div", { children: result.snapshotId }) : null,
                jsx("div", { children: t("entitySearchScope", {
                  name: result.scope?.name || ("#" + result.entityId),
                  eligible: result.scope?.eligibleCount ?? 0,
                  raw: result.scope?.rawCount ?? 0,
                }) }),
                jsx("div", { children: t("entitySearchWork", {
                  nodes: result.work?.examinedNodes ?? 0,
                  edges: result.work?.examinedEdges ?? 0,
                  ms: Math.round(result.work?.cpuMs ?? 0),
                  calls: result.work?.embeddingCalls ?? 0,
                }) }),
              ] }),
              result.state === "scope_anchor_only" ? jsx("div", { style: ui.hint, children: L.entitySearchScopeAnchorOnly }) : null,
              result.state === "no_candidates" ? jsx("div", { style: ui.hint, children: L.entitySearchNoCandidates }) : null,
              jsx("div", { style: { ...ui.hint, fontWeight: 600 }, children: L.entitySearchAnswerability }),
              semanticNote ? jsx("div", { style: { ...ui.hint, color: "var(--tvt-warn, inherit)" }, role: "status", children: semanticNote }) : null,
              (result.warnings || []).filter(w => w.code === 'CURRENT_OUTSIDE_SCOPE').length
                ? jsx("div", { style: { ...ui.hint, color: "var(--tvt-warn, inherit)" }, children: t("entitySearchWarnings", { n: result.warnings.filter(w => w.code === 'CURRENT_OUTSIDE_SCOPE').length }) })
                : null,
              ...(result.warnings || []).filter(w => w.code === 'MULTIPLE_CURRENT_FACTS').map(w => jsx('div', { role: 'status', style: ui.hint,
                children: L.memoryAmbiguity + ' ' + w.name + ' · ' + w.ids.map(id => '#' + id).join(', ') }, w.ids.join(':'))),
              result.memoryPack ? jsxs('section', { style: ui.card, children: [
                jsx('strong', { children: L.memoryPackTitle + ' · ' + result.memoryPack.estimatedTokens + ' / ' + result.memoryPack.budgetTokens }),
                jsx('div', { style: ui.hint, children: L.memoryPackHint }),
                jsx('pre', { style: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: 12 }, children: result.memoryPack.context }),
                result.memoryPack.omittedIds?.length ? jsx('div', { style: ui.hint, children: 'ctx_read: ' + result.memoryPack.omittedIds.map(id => '#' + id).join(', ') }) : null,
              ] }) : null,
              candidates(result.textCandidates, L.entitySearchTextChannel, result.channels?.text?.truncated),
              candidates(result.semanticCandidates, L.entitySearchSemanticChannel, result.channels?.semantic?.truncated),
            ] }) : !esBusy && !esError ? jsx("div", { style: ui.hint, children: L.entitySearchIdle }) : null,
          ],
        });
      };

      const reset = () => {
        clearEntitySearch();
        setEsEntityId("");
        setEsEntityName("");
        setEsQuery("");
        setEsPackTokens("0");
        setEsSnapshotId("");
      };
      return { render: entitySearchCard, result: esResult, clear: clearEntitySearch, reset };
    }

    function useTaskChanges(currentCwd, nodeInfoGeneration, esResult) {
      const [taskChanges,setTaskChanges]=react.useState(emptyTaskChanges);
      const taskChangeSeq=react.useRef(0);

      const runTaskChanges = async (action = 'preview', saved) => {
        const cwd = currentCwd(), generation = nodeInfoGeneration.current;
        const entityId = saved?.entityId ?? Number(taskChanges.entityId), preview = taskChanges.result;
        const resume = action === 'resume', list = action === 'list', reading = list || resume || action === 'preview';
        const token = action === 'forget' ? saved?.forgetRevision ?? preview?.forgetRevision : preview?.viewRevision;
        if (!cwd || taskChanges.busy || (resume && !taskChanges.entityId.trim()) || (!resume && !list && (!Number.isSafeInteger(entityId) || entityId <= 0))
            || (!reading && (!token || (!saved && (preview?.scope?.entityId !== entityId || preview.cwd !== cwd))))) return;
        const seq = ++taskChangeSeq.current;
        const isCurrent = () => seq === taskChangeSeq.current && cwd === currentCwd() && generation === nodeInfoGeneration.current;
        setTaskChanges(p => ({...p, busy:true, error:'', note:'', choices:[], resume:null, ...(action==='preview'||resume ? {result:null} : {})}));
        try {
          const params = new URLSearchParams({cwd, ...(action==='preview' ? {entityId} : {})});
          if (resume) {
            const label = taskChanges.entityId.trim();
            const selector = /^[1-9]\d*$/.test(label) ? {entityId} : {entityName:label};
            const value = await api('/api/dsh-trivium/task-resume?' + params, {
              method:'POST', headers:{'content-type':'application/json'},
              body:JSON.stringify({...selector,query:taskChanges.focus.trim() || 'resume task'}),
            });
            if (isCurrent()) setTaskChanges(p=>({...p,busy:false,entityId:String(value.scope.entityId),resume:value}));
            return;
          }
          const result = await api('/api/dsh-trivium/task-changes?' + params, reading ? undefined : {
            method:'POST', headers:{'content-type':'application/json'},
            body:JSON.stringify({entityId,viewRevision:token,action}),
          });
          if (isCurrent()) setTaskChanges(p => {
            if (list) return {...p,busy:false,checkpoints:result.checkpoints};
            if (action==='forget') return {...p,busy:false,note:L.taskChangeForgotten,
              result:p.result?.scope?.entityId===entityId?null:p.result,
              checkpoints:p.checkpoints?.filter(item=>item.entityId!==entityId)??null};
            return {...p,busy:false,result,
              ...(result.receipt?.action==='remembered'?{note:L.taskChangeRemembered,checkpoints:null}:{})};
          });
        } catch (error) {
          if (isCurrent()) setTaskChanges(p => ({...p,busy:false,result:action==='list'?p.result:null,
            choices:Array.isArray(error.body?.choices)?error.body.choices:[],
            ...(action==='forget'?{checkpoints:null}:{}),
            error:error.code === 'TASK_CHANGES_PREVIEW_CHANGED' ? L.taskChangeConflict : entitySearchFailure(error)}));
        }
      };
      const setTaskChangeEntity = entityId => {
        taskChangeSeq.current += 1;
        setTaskChanges(p=>({...emptyTaskChanges(),entityId,focus:p.focus,checkpoints:p.checkpoints}));
      };
      const taskChangesCard = () => {
        const {entityId, result, busy, error, note, checkpoints, focus, resume, choices} = taskChanges;
        const id = Number(entityId);
        const selectable = esResult?.source === 'live' && esResult.entityId;
        return jsxs('div', {'data-page-card':'task-changes', style:ui.card, children:[
          jsx('div', {style:ui.cardTitle, children:L.taskChangesTitle}),
          jsx('div', {style:ui.hint, children:L.taskChangesHint}),
          jsx('input', {'aria-label':L.taskChangesEntity, placeholder:L.taskChangesEntity, maxLength:160,
            value:entityId, disabled:busy, onChange:event=>setTaskChangeEntity(event.target.value)}),
          jsx('input', {'aria-label':L.taskFocus,placeholder:L.taskFocus,maxLength:1024,value:focus,disabled:busy,
            onChange:event=>{const value=event.target.value;setTaskChanges(p=>({...p,focus:value,resume:null,error:''}));}}),
          jsxs('div', {style:{display:'flex',gap:8,flexWrap:'wrap'}, children:[
            selectable ? jsx(Button, {variant:'outline',size:'sm',disabled:busy,onClick:()=>setTaskChangeEntity(String(selectable)),children:L.taskChangesUseEntity}) : null,
            jsx(Button,{variant:'outline',size:'sm',disabled:busy||!currentCwd()||!entityId.trim(),onClick:()=>runTaskChanges('resume'),children:L.taskResume}),
            jsx(Button, {variant:'outline',size:'sm',disabled:busy||!currentCwd()||!/^[1-9]\d*$/.test(entityId)||!Number.isSafeInteger(id),
              onClick:()=>runTaskChanges(),children:L.taskChangePreview}),
            result ? jsx(Button, {variant:'outline',size:'sm',disabled:busy,onClick:()=>runTaskChanges('remember'),children:L.taskChangeRemember}) : null,
            result?.forgetRevision ? jsx(Button, {variant:'outline',size:'sm',disabled:busy,onClick:()=>runTaskChanges('forget'),children:L.taskChangeForget}) : null,
            jsx(Button,{variant:'outline',size:'sm',disabled:busy||!currentCwd(),onClick:()=>runTaskChanges('list'),children:L.taskChangeList}),
          ]}),
          error ? jsx('div',{role:'alert',children:error}) : null,
          note ? jsx('div',{role:'status',children:note}) : null,
          ...choices.map(choice=>jsx(Button,{variant:'outline',size:'sm',onClick:()=>setTaskChangeEntity(String(choice.id)),
            children:'#'+choice.id+' · '+choice.name},choice.id)),
          resume ? jsxs('div',{style:{overflowWrap:'anywhere'},children:[
            jsx('div',{role:'status',children:[resume.scope.name,L.taskChangeStates[resume.state],resume.checkpointAt,
              L.estimate+' '+resume.estimatedTokens+'/'+resume.budgetTokens+' tokens'].filter(Boolean).join(' · ')}),
            resume.scopeGaps ? jsx('div',{children:L.taskChangeScopeGap}) : null,
            resume.evidenceIncomplete ? jsx('div',{children:L.taskIncomplete}) : null,
            ...resume.facts.map(row=>jsxs('div',{style:{paddingTop:8},children:[
              jsx('strong',{children:[row.review?.length?L.taskReview:'',row.replaces?.map(id=>'#'+id).join(', '),
                row.replaces?'→':'','#'+row.id,row.name,L.taskChangeKinds[row.change],row.until].filter(Boolean).join(' ')}),
              row.review?.length ? jsx('div',{children:row.review.map(reason=>L.taskReviewReasons[reason]||reason).join(' · ')}) : null,
              jsx('div',{style:{whiteSpace:'pre-wrap'},children:row.text}),
              ...(row.evidence||[]).map(link=>jsx('div',{style:ui.hint,children:'#'+link.evidenceId+' · '+(L.documentStates[link.status]||link.status)},link.evidenceId)),
            ]},row.id)),
            ...resume.retired.map(row=>jsx('div',{children:'#'+row.retiredId+' · '+L.taskChangeKinds[row.reason]},row.retiredId)),
            jsx('div',{style:ui.hint,children:t('taskOmitted',{facts:resume.omittedFacts,retired:resume.omittedRetired})}),
            resume.omittedReview ? jsx('div',{children:t('taskReviewOmitted',{count:resume.omittedReview})}) : null,
            jsxs('details',{children:[jsx('summary',{children:L.taskContext}),jsx('pre',{style:{whiteSpace:'pre-wrap'},children:resume.context})]}),
          ]}) : null,
          checkpoints && !checkpoints.length ? jsx('div',{role:'status',children:L.taskChangeStates.no_checkpoint}) : null,
          ...(checkpoints||[]).map(item=>jsxs('div',{style:{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'},children:[
            jsx('span',{children:'#'+item.entityId+' · '+item.savedAt}),
            jsx(Button,{variant:'outline',size:'sm',disabled:busy,onClick:()=>setTaskChangeEntity(String(item.entityId)),children:L.taskChangeChoose}),
            jsx(Button,{variant:'outline',size:'sm',disabled:busy,onClick:()=>runTaskChanges('forget',item),children:L.taskChangeForget}),
          ]},item.entityId)),
          result ? jsxs('div', {children:[
            jsx('div',{role:'status',children:[result.scope?.name || '#'+entityId,L.taskChangeStates[result.state],result.checkpointAt].filter(Boolean).join(' · ')}),
            result.scopeGaps ? jsx('div',{style:ui.hint,children:L.taskChangeScopeGap}) : null,
            result.changes?.length ? jsx('ul',{style:{maxHeight:250,overflowY:'auto'},children:result.changes.map((change,index)=>{
              const candidate = change.replacement || change;
              return jsxs('li',{style:{overflowWrap:'anywhere',paddingBottom:8},children:[
                jsx('strong',{children:(L.taskChangeKinds[change.kind]||change.kind)+' · #'+change.id+(change.replacement?' → #'+candidate.id:'')}),
                candidate.name ? jsx('span',{children:' · '+candidate.name}) : null,
                candidate.text ? jsx('div',{style:{whiteSpace:'pre-wrap'},children:candidate.text}) : null,
              ]},change.kind+':'+change.id+':'+index);
            })}) : null,
          ]}) : null,
        ]});
      };

      const reset = () => {
        taskChangeSeq.current++;
        setTaskChanges(emptyTaskChanges());
      };
      const invalidateResume = () => {
        taskChangeSeq.current++;
        setTaskChanges(p => ({ ...p, busy: false, resume: null }));
      };
      return { render: taskChangesCard, reset, invalidateResume };
    }

    const mergeCitationPages = (previous, incoming) => {
      const cached = previous?.citationCache || previous;
      const page = incoming.links || [];
      const pageIds = new Set(page.map(link=>String(link.evidenceId)));
      const byId = new Map([...(cached?.links||[]),...page].map(link=>[String(link.evidenceId),link]));
      const perId = new Map();
      for (const group of [...(cached?.citationGroups||[]),...(incoming.citationGroups||[])]) {
        for (const id of group.evidenceIds) perId.set(String(id),group.key);
      }
      const keyOf = link => {
        const id = String(link.evidenceId);
        return perId.get(id) || 'single:'+id;
      };
      const membership = links => {
        const groups = new Map();
        for (const link of links) {
          const key = keyOf(link);
          if (!groups.has(key)) groups.set(key,[]);
          groups.get(key).push(link.evidenceId);
        }
        return [...groups].map(([key,evidenceIds])=>({key,evidenceIds}));
      };
      const retained = [...byId.values()].slice(-120);
      const pageKeys = new Set(page.map(keyOf));
      // Keep normal page navigation: only exact citation siblings of a
      // group on this page are brought forward from older loaded pages.
      const links = [...page, ...retained.filter(link=>!pageIds.has(String(link.evidenceId))&&pageKeys.has(keyOf(link)))];
      return {...previous,...incoming,links,citationWindowDropped:previous?.citationWindowDropped||byId.size>retained.length,
        citationCache:{links:retained,citationGroups:membership(retained)},citationGroups:membership(links)};
    };

    function useDocumentEvidence(currentCwd, nodeInfoGeneration, askConfirm, invalidateReads) {
      const [documentForm,setDocumentForm]=react.useState(emptyDocumentForm);
      const documentSeq=react.useRef(0);
      const [directoryImport,setDirectoryImport]=react.useState(emptyDirectoryImport);
      const directorySeq=react.useRef(0);
      const [sourceSearch,setSourceSearch]=react.useState(emptySourceSearch);
      const sourceSearchSeq = react.useRef(0);

      const documentAction=async (action,selection)=>{
        const scope=currentCwd(),generation=nodeInfoGeneration.current;
        if(!scope||documentForm.busy)return;
        const reviewing = action === 'resolve' || action === 'reopen';
        if (action === 'resolve') {
          const confirmed = await askConfirm({title:L.documentResolve,confirmLabel:L.documentResolve,
            body:L.documentReviewHint+' #'+selection.factId+' · '+selection.sourceId});
          if (!confirmed || scope !== currentCwd() || generation !== nodeInfoGeneration.current) return;
        }
        const pageRequest = action === 'moreSources' || action === 'moreLinks';
        const seq=++documentSeq.current;
        setDocumentForm(p=>({...p,busy:true,error:'',note:''}));
        try {
          let result;
          if(action==='search') {
            const params=new URLSearchParams({cwd:scope,documentId:documentForm.document.document_id,
              revision:documentForm.document.revision,query:documentForm.query});
            result=await api('/api/dsh-trivium/document-evidence?'+params);
          } else if(action==='load' || pageRequest) {
            const params=new URLSearchParams({cwd:scope,groupCitations:'1'});
            const filter=action==='moreLinks' ? documentForm.data.linkScope || documentForm : selection || documentForm;
            if(filter.sourceId)params.set('sourceId',filter.sourceId);
            if(filter.factId)params.set('factId',filter.factId);
            if(action==='moreSources')params.set('documentAfter',documentForm.data.nextDocumentAfter);
            if(action==='moreLinks')params.set('evidenceAfter',documentForm.data.nextEvidenceAfter);
            result=await api('/api/dsh-trivium/document-evidence?'+params);
          } else {
            const request=reviewing ? {action,evidenceId:selection.evidenceId,reviewRevision:selection.reviewRevision}
              :action==='save'?{action,sourceId:documentForm.sourceId,content:documentForm.content,
              ...(documentForm.document?{documentId:Number(documentForm.document.document_id),expectedRevision:documentForm.document.revision}:{})}
              :{action,factId:Number(documentForm.factId),documentId:Number(documentForm.document?.document_id),revision:documentForm.document?.revision,quote:documentForm.quote,
                ...(documentForm.reference?{reference:documentForm.reference}:{})};
            result=await api('/api/dsh-trivium/document-evidence?'+new URLSearchParams({cwd:scope,groupCitations:'1'}),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(request)});
          }
          if(seq!==documentSeq.current||scope!==currentCwd()||generation!==nodeInfoGeneration.current)return;
          if (reviewing || action==='save' || action==='attach') {
            invalidateReads();
          }
          setDocumentForm(p=>({...p,busy:false,error:'',note:reviewing||action==='save'||action==='attach'?L.documentSaved:'',
            ...(selection&&!reviewing?{...selection,content:''}:{}),
            ...(action==='search'?{search:result}:action==='load'||action==='save'?{search:null,reference:null,quote:''}:{}),
            ...(result.document?{document:result.document,sourceId:result.document.source_id,content:result.document.content}:{}),
            ...(action==='load'?{data:result,document:result.document || null}:{}),
            ...(pageRequest?{data:action==='moreLinks'?mergeCitationPages(p.data,result):{...p.data,...result}}:{}),
            ...(result.review?{data:{...p.data,...result.review,nextDocumentAfter:null,citationCache:null,citationWindowDropped:false,
              linkScope:action==='save'?{sourceId:p.sourceId}:{factId:reviewing?result.factId:p.factId}}}:{}),
            ...(result.reviewUnavailable?{data:null,error:result.warning}:{})}));
        }catch(error){if(seq===documentSeq.current&&scope===currentCwd()&&generation===nodeInfoGeneration.current)setDocumentForm(p=>({...p,busy:false,search:null,error:String(error.message||error)}));}
      };
      const directoryAction=async action=>{
        const scope=currentCwd(),generation=nodeInfoGeneration.current;
        const {dir,preview,busy}=directoryImport;
        const confirming=action==='confirm';
        if(!scope||busy||!dir.trim()||(confirming&&!preview))return;
        const seq=++directorySeq.current;
        const current=()=>seq===directorySeq.current&&scope===currentCwd()&&generation===nodeInfoGeneration.current;
        setDirectoryImport(p=>({...p,busy:true,error:'',result:null,preview:confirming?p.preview:null}));
        try {
          const endpoint='/api/dsh-trivium/document-evidence/directory?';
          const params=new URLSearchParams({cwd:scope,...(!confirming?{dir:dir.trim()}: {})});
          const result=await api(endpoint+params,confirming?{method:'POST',headers:{'content-type':'application/json'},
            body:JSON.stringify({dir:dir.trim(),previewId:preview.previewId})}:undefined);
          if (!current()) return;
          if (confirming && result.updated?.length) {
            invalidateReads();
            documentSeq.current++;
            setDocumentForm(p=>({...p,busy:false,data:null,search:null}));
          }
          setDirectoryImport(p=>({...p,busy:false,preview:confirming?null:result,result:confirming?result:null}));
        }catch(error){
          if(!current())return;
          const message=error.code==='DOCUMENT_DIRECTORY_CHANGED'?L.directoryChanged: error.code==='DOCUMENT_DIRECTORY_SCOPE'?L.directoryScope:String(error.message||error);
          setDirectoryImport(p=>({...p,busy:false,preview:null,error:message}));
        }
      };

      const directoryControls=()=>{
        const {dir,preview,result,busy,error}=directoryImport;
        const receipt=preview||result;
        const review=(sourceId,factId='')=>documentAction('load',{sourceId,factId:String(factId)});
        const changes=preview && (preview.counts.added+preview.counts.updated>0);
        return jsxs('details',{'data-document-directory':true,children:[
          jsx('summary',{children:L.directoryImport}),
          jsx('div',{style:ui.hint,children:L.directoryHint}),
          jsx('a',{href:'https://github.com/QWQcool/dsh-trivium/blob/main/docs/'+L.workspaceMoveGuideFile,
            target:'_blank',rel:'noreferrer',children:L.workspaceMoveGuide}),
          jsx('input',{'aria-label':L.directoryPath,placeholder:'docs/runbooks',value:dir,maxLength:1024,disabled:busy,
            onChange:event=>setDirectoryImport({...emptyDirectoryImport(),dir:event.target.value})}),
          jsx(Button,{variant:'outline',size:'sm',disabled:busy||!dir.trim()||!currentCwd(),onClick:()=>directoryAction('preview'),children:L.directoryPreview}),
          error?jsx('div',{role:'alert',children:error}):null,
          receipt?jsx('div',{role:'status',children:[result?L.directoryResult:receipt.directory,
            ...Object.entries(receipt.counts).map(([key,value])=>`${L.directoryCounts[key]} ${value}`)].join(' · ')}):null,
          ...(preview?.files||[]).map(file=>jsx('div',{style:ui.hint,children:`${L.directoryActions[file.action]} · ${file.path}`},file.path)),
          preview?jsx(Button,{variant:'outline',size:'sm',disabled:busy||!changes,onClick:()=>directoryAction('confirm'),children:L.directoryConfirm}):null,
          ...(result ? [...result.added,...result.updated] : []).map(file=>jsxs('div',{style:ui.hint,children:[
            jsx('span',{children:file.path}),
            jsx(Button,{variant:'outline',size:'sm',disabled:documentForm.busy,onClick:()=>review(file.sourceId),children:L.directoryView}),
            file.affectedFactIds?.length?jsxs('div',{children:[L.directoryAffected,
              ...file.affectedFactIds.map(id=>jsx(Button,{variant:'outline',size:'sm',disabled:documentForm.busy,
                'aria-label':`${L.directoryAffected} #${id}`,onClick:()=>review(file.sourceId,id),children:`#${id}`},id))]}):null,
            file.moreLinks?jsx('div',{children:L.directoryMore}):null,
            file.reviewUnavailable?jsx('div',{role:'status',children:L.directoryReviewUnavailable}):null,
          ]},file.sourceId)),
          receipt?.skipped?.length?jsxs('details',{children:[jsx('summary',{children:`${L.directoryCounts.skipped} ${receipt.skipped.length}`}),
            ...receipt.skipped.map(({path,reason},index)=>jsx('div',{style:ui.hint,children:`${path} · ${L.directoryReasons[reason]||reason}`},index))]}):null,
        ]});
      };
      const chooseDocumentFile=async event=>{
        const input=event.currentTarget || event.target,file=input.files?.[0],scope=currentCwd(),generation=nodeInfoGeneration.current;
        input.value='';
        if(!file||!scope||documentForm.busy)return;
        const seq=++documentSeq.current;
        const current=()=>seq===documentSeq.current&&scope===currentCwd()&&generation===nodeInfoGeneration.current;
        setDocumentForm(p=>({...p,busy:true,error:'',note:''}));
        try {
          if(!/\.(?:md|markdown|txt)$/iu.test(file.name)||file.size<=0||file.size>65536)throw new Error(L.documentFileInvalid);
          const bytes=await file.arrayBuffer();
          if(bytes.byteLength>65536)throw new Error(L.documentFileInvalid);
          const content=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
          if(!content.trim()||/[\x00-\x08\x0b\x0c\x0e-\x1f]/u.test(content))throw new Error(L.documentFileInvalid);
          if(current())setDocumentForm(p=>{
            const sourceId=p.sourceId.split('/').at(-1)===file.name?p.sourceId:file.name;
            return {...p,sourceId,content,quote:'',reference:null,search:null,busy:false,note:L.documentFileReady,
              ...(sourceId===p.sourceId?{}:{document:null,data:null})};
          });
        } catch { if(current())setDocumentForm(p=>({...p,busy:false,error:L.documentFileInvalid})); }
      };
      const documentLine=position=>position ? `${L.documentRange} ${position.line}:${position.column}` : '';
      const sourceSearchAction = async (action) => {
        const cwd = currentCwd(), generation = nodeInfoGeneration.current;
        const {busy, next, picked, query} = sourceSearch;
        if (!cwd || busy || (action === 'more' && !next) || (action === 'search' && (!picked.length || !query.trim()))) return;
        const seq = ++sourceSearchSeq.current;
        const isCurrent = () => seq === sourceSearchSeq.current && cwd === currentCwd() && generation === nodeInfoGeneration.current;
        setSourceSearch(p=>({...p,busy:true,error:'',result:null}));
        try {
          const result = action === 'search'
            ? await api('/api/dsh-trivium/document-evidence/search-sources?'+new URLSearchParams({cwd}), {
                method:'POST',headers:{'content-type':'application/json'},
                body:JSON.stringify({sources:picked,query:query.trim()}),
              })
            : await api('/api/dsh-trivium/document-evidence?'+new URLSearchParams({cwd,sourcesOnly:'1',
                ...(action === 'more' ? {documentAfter:next} : {})}));
          if (isCurrent()) setSourceSearch(p=>({...p,busy:false,...(action === 'search' ? {result} : {
            loaded:true, documents:result.documents||[], next:result.nextDocumentAfter, picked:action==='more'?p.picked:[],
          })}));
        } catch (error) {
          if (isCurrent()) setSourceSearch(p=>({...p,busy:false,error:String(error.message||error)}));
        }
      };
      const toggleEvidenceSource = document => setSourceSearch(p => {
        const at = p.picked.findIndex(source => source.documentId === document.documentId);
        if (at === -1 && p.picked.length >= 8) return p;
        const selection = {sourceId:document.sourceId,documentId:document.documentId,revision:document.revision};
        return {...p, result:null, error:'', picked:at===-1 ? [...p.picked, selection] : p.picked.filter((_,i)=>i!==at)};
      });
      const sourceSearchControls = () => {
        const {loaded, picked, documents, next, busy, query, error, result} = sourceSearch;
        return jsxs('details', {'data-document-source-search':true,children:[
          jsx('summary',{children:L.documentSourceSearchTitle}),
          jsx('div',{style:ui.hint,children:L.documentSourceSearchHint}),
          jsx(Button,{variant:'outline',size:'sm',disabled:busy||!currentCwd(),onClick:()=>sourceSearchAction('load'),children:L.documentLoadSources}),
          loaded && !documents.length ? jsx('div',{role:'status',children:L.documentNoSources}) : null,
          ...documents.map(document=>{
            const checked = picked.some(source=>source.documentId===document.documentId);
            return jsxs('label',{style:{display:'block',overflowWrap:'anywhere',padding:'3px 0'},children:[
              jsx('input',{type:'checkbox',checked,disabled:busy||(!checked&&picked.length>=8),onChange:()=>toggleEvidenceSource(document)}),
              ' '+document.sourceId+' · #'+document.documentId,
            ]},document.documentId);
          }),
          next ? jsx(Button,{variant:'outline',size:'sm',disabled:busy,onClick:()=>sourceSearchAction('more'),children:L.documentNextSource}) : null,
          picked.length ? jsx('div',{style:{...ui.hint,overflowWrap:'anywhere'},children:L.documentPickedSources+' · '+picked.map(source=>source.sourceId).join(' · ')}) : null,
          jsx('input',{'aria-label':L.documentSourceSearchQuery,placeholder:L.documentSourceSearchQuery,maxLength:256,value:query,disabled:busy,
            onChange:event=>setSourceSearch(p=>({...p,query:event.target.value,result:null,error:''}))}),
          jsx(Button,{variant:'outline',size:'sm',disabled:busy||!picked.length||!query.trim(),onClick:()=>sourceSearchAction('search'),children:L.documentSearchSources}),
          error ? jsx('div',{role:'alert',children:error}) : null,
          result && !result.fragments?.length ? jsx('div',{role:'status',children:L.documentNoFragments}) : null,
          result?.truncated ? jsx('div',{role:'status',children:L.documentSourceSearchTruncated}) : null,
          ...(result?.fragments||[]).map(fragment=>jsxs('div',{style:{...ui.hint,overflowWrap:'anywhere',padding:'6px 0'},children:[
            jsx('strong',{children:fragment.sourceId+' · '+documentLine(fragment.start)}),
            jsx('div',{children:L.documentRevisionLabel+' · '+fragment.revision}),
            jsx('div',{style:{whiteSpace:'pre-wrap'},children:fragment.text}),
            jsx(Button,{variant:'outline',size:'sm',disabled:documentForm.busy||!!documentForm.content&&documentForm.content!==documentForm.document?.content,
              title:documentForm.content&&documentForm.content!==documentForm.document?.content?L.documentSaveFirst:undefined,
              onClick:()=>documentAction('load',{sourceId:fragment.sourceId,factId:documentForm.factId}),children:L.documentOpenSource}),
          ]},fragment.documentId+':'+fragment.reference.start_byte+':'+fragment.reference.end_byte)),
        ]});
      };
      const citationCards = data => {
        const remaining = new Map((data?.links||[]).map(link=>[String(link.evidenceId),link]));
        const groups = [];
        for (const group of data?.citationGroups||[]) {
          const links = [];
          for (const id of group.evidenceIds) {
            const link = remaining.get(String(id));
            if (link) { remaining.delete(String(id)); links.push(link); }
          }
          if (links.length) groups.push({key:group.key,links});
        }
        for (const [id,link] of remaining) groups.push({key:'single:'+id,links:[link]});
        return groups.map(({key,links})=>{
          const first=links[0];
          return jsxs('div', {'data-document-citation-count':links.length,style:{...ui.hint,overflowWrap:'anywhere',padding:'6px 0'},children:[
            jsx('strong',{children:first.sourceId+(first.location?.start?' · '+documentLine(first.location.start):'')}),
            jsx('div',{style:{whiteSpace:'pre-wrap'},children:first.quote}),
            ...links.map(link=>jsxs('div',{children:[
              '#'+link.factId+' · '+(link.closed?L.documentClosed:link.needsReview?L.documentReview+' · '+(L.documentStates[link.status]||L.documentReview)
                :link.status==='source_unchanged'?L.documentExcerptUnchanged:L.documentCurrent),
              link.reviewCount ? jsx('div',{children:L.documentReviewCount+' · '+link.reviewCount+' · '+link.lastReview.at}) : null,
              link.reviewRevision ? jsx('div',{style:{whiteSpace:'pre-wrap'},children:L.documentFactNow+' · '+link.factText}) : null,
              link.comparison?jsxs('details',{children:[jsx('summary',{children:L.documentCompare+' · #'+link.factId}),
                jsx('div',{style:{overflowWrap:'anywhere'},children:L.documentPreviousQuote+' · '+link.comparison.previous.revision}),
                jsx('div',{style:{whiteSpace:'pre-wrap'},children:link.comparison.previous.text}),
                jsx('div',{children:(link.comparison.current.match==='same-excerpt'?L.documentCurrentQuote:L.documentNearby)+' · '+documentLine(link.comparison.current.start)}),
                jsx('div',{style:{whiteSpace:'pre-wrap'},children:link.comparison.current.text}),
                link.needsReview&&link.comparison.current.match==='same-excerpt'?jsx('div',{children:L.documentCheckContext}):null,
              ]}):null,
              link.reviewRevision ? jsx(Button,{variant:'outline',size:'sm',disabled:documentForm.busy,
                onClick:()=>documentAction(link.closed?'reopen':'resolve',link),
                children:link.closed?L.documentReopen:L.documentResolve}) : null,
            ]},link.evidenceId)),
          ]},key);
        });
      };

      const documentEvidenceCard=()=>jsxs('div',{'data-page-card':'document-evidence',style:ui.card,children:[
        jsx('div',{style:ui.cardTitle,children:L.documentTitle}),jsx('div',{style:ui.hint,children:L.documentHint}),
        directoryControls(),
        sourceSearchControls(),
        jsx('input',{key:currentCwd(),type:'file',accept:'.md,.markdown,.txt','aria-label':L.documentPick,disabled:documentForm.busy,onChange:chooseDocumentFile}),
        ...[['sourceId',L.documentSource],['factId',L.documentFact]].map(([key,label])=>jsx('input',{'aria-label':label,placeholder:label,value:documentForm[key],disabled:documentForm.busy,
          onChange:event=>setDocumentForm(p=>({...p,[key]:event.target.value,data:null,...(key==='sourceId'?{document:null,quote:'',reference:null,search:null}:{}),note:''}))},key)),
        jsx('textarea',{'aria-label':L.documentContent,placeholder:L.documentContent,rows:4,maxLength:65536,value:documentForm.content,disabled:documentForm.busy,onChange:event=>setDocumentForm(p=>({...p,content:event.target.value,search:null,reference:null,note:''}))}),
        jsx('textarea',{'aria-label':L.documentQuote,placeholder:L.documentQuote,rows:2,maxLength:2000,value:documentForm.quote,disabled:documentForm.busy,onChange:event=>setDocumentForm(p=>({...p,quote:event.target.value,reference:null,note:''}))}),
        jsxs('div',{style:{display:'flex',gap:8,flexWrap:'wrap'},children:[
          jsx(Button,{variant:'outline',size:'sm',disabled:documentForm.busy,onClick:()=>documentAction('load'),children:L.documentLoad}),
          jsx(Button,{variant:'outline',size:'sm',disabled:documentForm.busy||!documentForm.sourceId||!documentForm.content,onClick:()=>documentAction('save'),children:L.documentSave}),
          jsx(Button,{variant:'outline',size:'sm',disabled:documentForm.busy||!documentForm.document||documentForm.content!==documentForm.document.content||!documentForm.factId||!documentForm.quote,onClick:()=>documentAction('attach'),children:L.documentAttach}),
        ]}),
        documentForm.error?jsx('div',{role:'alert',children:documentForm.error}):null,
        documentForm.note?jsx('div',{role:'status',children:documentForm.note}):null,
        documentForm.document&&documentForm.content!==documentForm.document.content?jsx('div',{role:'status',children:L.documentSaveFirst}):null,
        documentForm.document?jsxs('div',{children:[
          jsx('input',{'aria-label':L.documentSearchQuery,placeholder:L.documentSearchQuery,maxLength:256,value:documentForm.query,disabled:documentForm.busy,
            onChange:event=>setDocumentForm(p=>({...p,query:event.target.value,search:null}))}),
          jsx(Button,{variant:'outline',size:'sm',disabled:documentForm.busy||documentForm.content!==documentForm.document.content||!documentForm.query.trim(),
            onClick:()=>documentAction('search'),children:L.documentSearch}),
          documentForm.search&&!documentForm.search.fragments?.length?jsx('div',{role:'status',children:L.documentNoFragments}):null,
          ...(documentForm.search?.fragments || []).map(fragment=>jsxs('div',{style:ui.hint,children:[
            jsx('div',{children:documentLine(fragment.start)}),jsx('div',{style:{whiteSpace:'pre-wrap'},children:fragment.text}),
            jsx(Button,{variant:'outline',size:'sm',disabled:documentForm.busy,onClick:()=>setDocumentForm(p=>({...p,quote:fragment.text,reference:fragment.reference})),children:L.documentUseFragment}),
          ]},fragment.reference.start_byte)),
          documentForm.search?.context?jsx('textarea',{readOnly:true,rows:3,'aria-label':L.documentContext,value:documentForm.search.context}):null,
        ]}):null,
        ...(documentForm.data?.documents || []).map(d=>jsx('div',{style:ui.hint,children:`${d.sourceId} · #${d.documentId}`},d.documentId)),
        documentForm.data?.nextDocumentAfter ? jsx(Button, {variant:'outline',size:'sm',disabled:documentForm.busy,
          onClick:()=>documentAction('moreSources'),children:L.documentNextSource}) : null,
        documentForm.data?.reviewFactIds?.length ? jsx('div',{role:'status',
          children:`${L.documentReviewFacts} · ${documentForm.data.reviewFactIds.map(id=>'#'+id).join(', ')}`}) : null,
        documentForm.data?.citationWindowDropped ? jsx('div',{role:'status',children:L.documentCitationWindow}) : null,
        ...citationCards(documentForm.data),
        documentForm.data?.nextEvidenceAfter ? jsx(Button, {variant:'outline',size:'sm',disabled:documentForm.busy,
          onClick:()=>documentAction('moreLinks'),children:L.documentNextLink}) : null,
      ]});

      const reset = () => {
        documentSeq.current++;
        directorySeq.current++;
        sourceSearchSeq.current++;
        setDocumentForm(emptyDocumentForm());
        setDirectoryImport(emptyDirectoryImport());
        setSourceSearch(emptySourceSearch());
      };
      return { render: documentEvidenceCard, reset };
    }

