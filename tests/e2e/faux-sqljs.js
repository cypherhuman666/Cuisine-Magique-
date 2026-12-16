// Faux sql.js pour le test navigateur : relaie chaque appel vers un serveur Node (node:sqlite) en XHR synchrone.
window.initSqlJs = async () => {
  const appel = (op, sql, params) => {
    const x = new XMLHttpRequest();
    x.open('POST', '/__sql', false);
    x.setRequestHeader('content-type', 'application/json');
    x.send(JSON.stringify({ op, sql, params }));
    const r = JSON.parse(x.responseText);
    if (r.erreur) throw new Error(r.erreur);
    return r.lignes;
  };
  class Database {
    constructor() {}
    exec(sql) { appel('exec', sql); }
    run(sql, p = []) { appel('run', sql, p); }
    prepare(sql) {
      let lignes = [], i = -1;
      return {
        bind(p) { lignes = appel('all', sql, p || []); i = -1; return true; },
        step() { i++; return i < lignes.length; },
        getAsObject() { return lignes[i]; },
        free() {},
      };
    }
    export() { return new Uint8Array(0); }
    close() {}
  }
  return { Database };
};
