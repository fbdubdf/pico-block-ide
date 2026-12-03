export const validBoardPath = path => typeof path === 'string' && /^\/[\w./-]{1,120}$/.test(path) && !path.includes('..');
export function uploadPlan(path, bytes, token) {
    if (!validBoardPath(path)) throw new Error('파일 이름을 확인하세요.');
    if (!(bytes instanceof Uint8Array) || bytes.length > 200000) throw new Error('200KB 이내 파일을 선택하세요.');
    if (!/^[a-zA-Z0-9-]{8,48}$/.test(token)) throw new Error('임시 파일 이름을 만들지 못했어요.');
    const dir = path.slice(0,path.lastIndexOf('/')) || '/', temporary = (dir==='/'?'':dir)+'/.sinabro-'+token+'.tmp';
    const quote = JSON.stringify, lines = [], commands = [];
    // Encode each independently decoded 384-byte piece. Concatenating padded
    // base64 from 32768-byte slices used to truncate files at the first boundary.
    for (let i=0;i<bytes.length;i+=384) lines.push(`f.write(binascii.a2b_base64(${quote(btoa(String.fromCharCode(...bytes.subarray(i,i+384))))}))`);
    for(let k=0;k<lines.length||k===0;k+=40){
        // /lib/umqtt 처럼 여러 단계 폴더도 위에서부터 만든다
        const mkdir = !k && dir!=='/' ? dir.split('/').slice(1).map((_,i,a)=>'/'+a.slice(0,i+1).join('/')).map(d=>`try:\n    os.mkdir(${quote(d)})\nexcept OSError:\n    pass\n`).join('') : '';
        commands.push(`import os, binascii\n${mkdir}with open(${quote(temporary)}, ${quote(k?'ab':'wb')}) as f:\n${lines.slice(k,k+40).map(l=>'    '+l).join('\n')||'    pass'}\nprint('ok')`);
        if(!lines.length)break;
    }
    return { temporary, commands,
        commit:`import os\nif os.stat(${quote(temporary)})[6] != ${bytes.length}:\n    raise OSError('Upload size mismatch')\nos.rename(${quote(temporary)}, ${quote(path)})\nprint('ok')`,
        cleanup:`import os\ntry:\n    os.remove(${quote(temporary)})\nexcept OSError:\n    pass` };
}
