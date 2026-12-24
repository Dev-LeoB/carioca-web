let csrf = '';
export async function request(path, body, retry = false) {
    const options = body === undefined ? {} : {
        method:'POST', headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},
        body:JSON.stringify(body),
    };
    const send = () => fetch('/api/' + path,{...options,cache:'no-store',signal:AbortSignal.timeout(8000)});
    let response;
    try { response = await send(); }
    catch (error) {
        if (!retry) throw error;
        response = await send();
    }
    const result = await response.json();
    if (!response.ok) throw Object.assign(new Error(result.error),{status:response.status});
    if (result.csrf) csrf = result.csrf;
    return result;
}
export function actionId() {
    return Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2,'0')).join('');
}
