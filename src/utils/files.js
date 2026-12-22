export function download(name,contents){
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([contents],{type:'application/octet-stream'}));
  link.download=name.replace(/[\\/:*?"<>|]/g,'_');
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}
