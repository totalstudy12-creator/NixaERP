import{r as e}from"./rolldown-runtime-hePW80VL.js";import{k as t}from"./vendor-charts-DUlXSztY.js";import{t as n}from"./vendor-react-Dj22nCej.js";var r=e(t(),1),i=n(),a=`NIXA ERP ENTERPRISES`,o=[`Jan`,`Feb`,`Mar`,`Apr`,`May`,`Jun`,`Jul`,`Aug`,`Sep`,`Oct`,`Nov`,`Dec`],s=new Intl.NumberFormat(`en-IN`,{minimumFractionDigits:2,maximumFractionDigits:2}),c=`1. Goods once sold will not be taken back without prior authorization.
2. Interest @ 18% p.a. will be charged if payment is not received within due date.
3. Subject to jurisdiction of local courts only.`,l=e=>{let t=typeof e==`number`?e:parseFloat(String(e));return Number.isFinite(t)?t:0},u=e=>e==null?``:String(e),d=e=>s.format(l(e)),f=e=>{if(!e)return`-`;let t=String(e).trim(),n=/^(\d{4})-(\d{2})-(\d{2})/.exec(t);if(n){let[,e,t,r]=n;return`${r} ${o[parseInt(t,10)-1]??t} ${e}`}let r=new Date(t);return Number.isNaN(r.getTime())?`-`:r.toLocaleDateString(`en-IN`,{day:`2-digit`,month:`short`,year:`numeric`})},p=(e,t,n)=>{let r=[e,t].filter(Boolean).join(`, `);return r?n?`${r} - ${n}`:r:n?`PIN - ${n}`:``},m=e=>{if(typeof e!=`string`)return null;let t=e.trim();return t&&(/^https?:\/\//i.test(t)||/^data:image\//i.test(t)||t.startsWith(`/`)&&!t.startsWith(`//`))?t:null},h=e=>{let t=[``,`One`,`Two`,`Three`,`Four`,`Five`,`Six`,`Seven`,`Eight`,`Nine`],n=[`Ten`,`Eleven`,`Twelve`,`Thirteen`,`Fourteen`,`Fifteen`,`Sixteen`,`Seventeen`,`Eighteen`,`Nineteen`],r=[``,``,`Twenty`,`Thirty`,`Forty`,`Fifty`,`Sixty`,`Seventy`,`Eighty`,`Ninety`],i=e=>{if(e===0)return``;let i=Math.floor(e/100),a=e%100,o=``;return i>0&&(o+=`${t[i]} Hundred `),a===0||(a<10?o+=t[a]:a<20?o+=n[a-10]:(o+=r[Math.floor(a/10)],a%10&&(o+=` ${t[a%10]}`))),o.trim()},a=Math.max(0,l(e));if(a===0)return`Zero Rupees Only`;let o=Math.floor(a),s=Math.round((a-o)*100),c=Math.floor(o/1e7),u=Math.floor(o%1e7/1e5),d=Math.floor(o%1e5/1e3),f=o%1e3,p=[];c>0&&p.push(`${i(c)} Crore`),u>0&&p.push(`${i(u)} Lakh`),d>0&&p.push(`${i(d)} Thousand`),f>0&&p.push(i(f));let m=`${p.join(` `).trim()} Rupees`;return s>0&&(m+=` and ${i(s)} Paise`),`${m} Only`};function g(e){let t=e.company??{},n=e.branch??{},r=e.customer??{},i=e.bank??e.bank_account??{},o=u(t.name)||u(n.name)||a,s=u(n.address)||u(t.address)||u(t.street),d=u(n.city)||u(t.city),g=u(n.state)||u(t.state),_=u(n.pincode)||u(t.pincode),v=u(t.gstin)||u(t.gst_number)||u(n.gstin),y=u(t.pan)||u(n.pan),b=u(t.phone)||u(n.phone)||u(t.contact_no),x=u(t.email)||u(n.email),S=u(t.website),C=[];s&&C.push(s);let w=p(d,g,_);w&&C.push(w);let ee=[b?`Tel: ${b}`:``,x].filter(Boolean).join(` | `),T=u(r.name)||u(e.customer_name)||`Walk-in Customer`,E=u(e.billing_street)||u(r.billing_street)||u(r.address),D=u(e.billing_city)||u(r.billing_city)||u(r.city),O=u(e.billing_state)||u(r.billing_state)||u(r.state),te=u(e.billing_pincode)||u(r.billing_pincode)||u(r.pincode),k=u(r.phone)||u(r.contact_no)||u(e.contact_no),A=u(r.email),j=u(e.gstin)||u(r.gst_number)||u(r.gstin),M=u(e.pan)||u(r.pan),N=[];E&&N.push(E);let P=p(D,O,te);P&&N.push(P);let F=u(e.shipping_street)||u(r.shipping_street),ne=u(e.shipping_city)||u(r.shipping_city),re=u(e.shipping_state)||u(r.shipping_state),ie=u(e.shipping_pincode)||u(r.shipping_pincode),I=[];F&&I.push(F);let L=p(ne,re,ie);L&&I.push(L);let ae=Array.isArray(e.items)?e.items:[],R=0,z=0,B=0,V=0,H=ae.map((e,t)=>{let n=e,r=l(n.quantity??n.qty),i=l(n.unit_price??n.price),a=l(n.discount_amount),o=Math.max(0,r*i-a);return R+=o,z+=l(n.cgst_amount),B+=l(n.sgst_amount),V+=l(n.igst_amount),{idx:t+1,name:u(n.product?.name)||u(n.product_name)||`Product #${u(n.product_id)}`,description:u(n.description)||u(n.product?.description),hsn:u(n.hsn_sac_code)||u(n.product?.hsn_sac_code)||`-`,qty:r,uom:(u(n.uom)||u(n.product?.uom)||u(n.unit)||u(n.product?.unit)||`NOS`).toUpperCase(),rate:i,discount:a,gstRate:l(n.gst_slab??n.tax_rate??n.igst_percent),lineTotal:l(n.total)}}),U=(Array.isArray(e.payments)?e.payments:[]).map(e=>{let t=e;return{date:f(t.transaction_date||t.payment_date||t.created_at),mode:u(t.payment_method).toUpperCase()||`-`,reference:u(t.reference_no),amount:l(t.amount)}}),W=U.reduce((e,t)=>e+t.amount,0),G=l(e.total_amount),K=l(e.discount_amount),q=l(e.packing_charges),J=l(e.tcs_percent),oe=J>0?G*J/100:0,se=l(e.round_off),Y=Math.max(0,G-W),X=Y<=.01,ce=X?{label:`PAID`,color:`#15803d`,bg:`#dcfce7`}:W>0&&!X?{label:`PARTIAL`,color:`#b45309`,bg:`#fef3c7`}:{label:`DUE`,color:`#b91c1c`,bg:`#fee2e2`},Z=u(i.bank_name),Q=u(i.account_number)||u(i.account_no),le=u(i.ifsc_code)||u(i.ifsc),ue=u(i.branch_name),de={hasDetails:!!(Z||Q),bankName:Z,accountNo:Q,ifsc:le,branchName:ue},fe=(u(e.invoice_type)||`tax_invoice`).replace(/_/g,` `).toUpperCase(),pe=u(e.invoice_no)||`INV-#${u(e.id)}`,$=f(e.invoice_date||e.created_at),me=e.due_date?f(e.due_date):null,he=u(e.challan_no)||null,ge=u(e.po_no)||null,_e=u(e.terms_detail)||u(e.document_note)||c;return{company:{name:o,addressLines:C,gstin:v,pan:y,contact:ee,website:S,logoUrl:m(t.logo_url??t.logo??n.logo)},meta:{typeTitle:fe,invoiceNo:pe,invoiceDate:$,dueDate:me,challanNo:he,poNo:ge},status:ce,billing:{name:T,addressLines:N,phone:k,email:A,gstin:j,pan:M},shipping:{hasShipping:I.length>0,addressLines:I,placeOfSupply:O||g||`State of Sale`,deliveryMode:u(e.delivery_mode),ewayNo:u(e.eway_no),lrNo:u(e.lr_no)},items:H,totals:{taxableSubtotal:R,discount:K,cgst:z,sgst:B,igst:V,packing:q,tcs:oe,tcsPercent:J,roundOff:se,grand:G,paid:W,balance:Y},bank:de,payments:U,terms:_e,amountInWords:h(G)}}var _=`
  @page { size: A4 portrait; margin: 10mm 10mm 12mm 10mm; }
  *, *::before, *::after {
    box-sizing: border-box;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
  .a4-invoice-wrapper {
    width: 100%; max-width: 210mm; min-height: 297mm; margin: 0 auto;
    background: #ffffff; color: #1e293b;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    font-size: 11px; line-height: 1.45; padding: 8mm 10mm;
  }
  @media screen {
    .a4-invoice-wrapper {
      margin: 20px auto; box-shadow: 0 4px 24px rgba(0,0,0,0.08);
      border: 1px solid #e2e8f0; border-radius: 8px;
    }
  }
  @media screen and (max-width: 768px) {
    .a4-invoice-wrapper {
      padding: 16px 12px !important;
      margin: 8px auto !important;
      box-shadow: 0 1px 4px rgba(0,0,0,0.06) !important;
      border-radius: 8px !important;
      min-height: auto !important;
      max-width: 100% !important;
    }
    .inv-header {
      flex-direction: column !important;
      align-items: stretch !important;
      gap: 12px !important;
    }
    .inv-brand {
      max-width: 100% !important;
    }
    .inv-meta-box {
      text-align: left !important;
      min-width: 0 !important;
      padding-top: 8px !important;
      border-top: 1px dashed #cbd5e1 !important;
    }
    .inv-meta-table {
      margin-left: 0 !important;
      width: 100% !important;
    }
    .inv-parties {
      grid-template-columns: 1fr !important;
      gap: 8px !important;
    }
    .inv-bottom-section {
      grid-template-columns: 1fr !important;
      gap: 12px !important;
    }
    .inv-table-wrap {
      overflow-x: auto !important;
      -webkit-overflow-scrolling: touch !important;
      padding-bottom: 6px !important;
      margin-bottom: 12px !important;
    }
    table.inv-items-table {
      min-width: 640px !important;
    }
    .inv-footer {
      flex-direction: column !important;
      gap: 12px !important;
    }
    .inv-sign-block {
      text-align: left !important;
      width: 100% !important;
    }
    .inv-sign-line {
      margin-left: 0 !important;
      width: 180px !important;
    }
  }
  @media print {
    @page { size: A4 portrait; margin: 10mm 10mm 12mm 10mm; }
    html, body { margin: 0 !important; padding: 0 !important; background: #ffffff !important; }
    .a4-invoice-wrapper {
      box-shadow: none !important; border: none !important;
      padding: 0 !important; margin: 0 !important;
      width: 100% !important; max-width: 100% !important;
      min-height: auto !important;
    }
    .inv-header {
      flex-direction: row !important;
      align-items: flex-start !important;
    }
    .inv-brand {
      max-width: 60% !important;
    }
    .inv-meta-box {
      text-align: right !important;
      min-width: 200px !important;
      border-top: none !important;
      padding-top: 0 !important;
    }
    .inv-meta-table {
      margin-left: auto !important;
      width: auto !important;
    }
    .inv-parties {
      grid-template-columns: 1fr 1fr !important;
    }
    .inv-bottom-section {
      grid-template-columns: 1.15fr 0.85fr !important;
    }
    .inv-table-wrap {
      overflow: visible !important;
    }
    table.inv-items-table {
      min-width: 100% !important;
    }
    .inv-footer {
      flex-direction: row !important;
    }
    .inv-sign-block {
      text-align: right !important;
    }
    .inv-sign-line {
      margin-left: auto !important;
    }
    .no-print { display: none !important; }
  }

  .inv-header {
    display: flex; justify-content: space-between; align-items: flex-start;
    border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 12px;
  }
  .inv-brand { display: flex; align-items: flex-start; gap: 12px; max-width: 60%; }
  .inv-logo {
    width: 56px; height: 56px; object-fit: contain; border-radius: 6px;
    border: 1px solid #e2e8f0; padding: 2px;
  }
  .inv-logo-fallback {
    width: 52px; height: 52px; background: #0f172a; color: #ffffff;
    display: flex; align-items: center; justify-content: center;
    font-size: 20px; font-weight: 800; border-radius: 8px; letter-spacing: -0.5px;
  }
  .inv-company-name {
    font-size: 16px; font-weight: 800; color: #0f172a;
    letter-spacing: -0.3px; margin: 0 0 2px 0; text-transform: uppercase;
  }
  .inv-company-details { font-size: 10px; color: #475569; line-height: 1.35; }
  .inv-meta-box { text-align: right; min-width: 200px; }
  .inv-title {
    font-size: 20px; font-weight: 900; color: #0f172a;
    letter-spacing: 0.5px; margin: 0 0 4px 0;
  }
  .inv-badge-status {
    display: inline-block; padding: 2px 8px; border-radius: 4px;
    font-size: 9px; font-weight: 700; letter-spacing: 0.5px;
    text-transform: uppercase; margin-bottom: 6px;
  }
  .inv-meta-table { margin-left: auto; font-size: 10.5px; border-collapse: collapse; }
  .inv-meta-table td { padding: 1.5px 4px; }
  .inv-meta-label { color: #64748b; font-weight: 500; }
  .inv-meta-val { color: #0f172a; font-weight: 700; text-align: right; }

  .inv-parties {
    display: grid; grid-template-columns: 1fr 1fr;
    gap: 12px; margin-bottom: 12px;
  }
  .party-card {
    border: 1px solid #cbd5e1; border-radius: 6px;
    padding: 8px 10px; background: #f8fafc;
  }
  .party-header {
    font-size: 9.5px; font-weight: 800; text-transform: uppercase;
    letter-spacing: 0.5px; color: #475569;
    border-bottom: 1px solid #e2e8f0; padding-bottom: 3px; margin-bottom: 4px;
  }
  .party-name { font-size: 12px; font-weight: 700; color: #0f172a; margin: 0 0 2px 0; }
  .party-info { font-size: 10px; color: #475569; line-height: 1.35; }

  .inv-table-wrap { margin-bottom: 12px; }
  table.inv-items-table { width: 100%; border-collapse: collapse; font-size: 10px; }
  table.inv-items-table thead { display: table-header-group; }
  table.inv-items-table th {
    background: #0f172a; color: #ffffff; padding: 6px 6px;
    font-weight: 700; font-size: 9.5px; text-transform: uppercase;
    letter-spacing: 0.3px; border: 1px solid #0f172a;
  }
  table.inv-items-table td {
    padding: 5px 6px; border: 1px solid #cbd5e1; vertical-align: top;
  }
  table.inv-items-table tbody tr:nth-child(even) { background: #f8fafc; }
  table.inv-items-table tr { page-break-inside: avoid; break-inside: avoid; }

  .col-center { text-align: center; }
  .col-right  { text-align: right; }
  .item-title { font-weight: 700; color: #0f172a; font-size: 10.5px; }
  .item-desc {
    color: #475569; font-size: 9.5px; margin-top: 2px;
    white-space: pre-wrap; line-height: 1.3;
  }

  .inv-bottom-section {
    display: grid; grid-template-columns: 1.15fr 0.85fr; gap: 12px;
    page-break-inside: avoid; break-inside: avoid; margin-bottom: 12px;
  }
  .inv-words-box, .inv-bank-box, .inv-terms-box {
    border: 1px solid #cbd5e1; border-radius: 6px;
    padding: 8px 10px; margin-bottom: 8px;
  }
  .inv-words-box { background: #f8fafc; }
  .inv-bank-box, .inv-terms-box { background: #ffffff; }
  .inv-words-title {
    font-size: 9px; font-weight: 700; text-transform: uppercase;
    color: #64748b; margin-bottom: 2px;
  }
  .inv-words-text {
    font-size: 10px; font-weight: 700; color: #0f172a; font-style: italic;
  }
  .inv-bank-title, .inv-terms-title {
    font-size: 9.5px; font-weight: 800; text-transform: uppercase; color: #0f172a;
    border-bottom: 1px solid #e2e8f0; padding-bottom: 3px; margin-bottom: 4px;
  }
  .inv-terms-text {
    font-size: 9px; color: #475569; white-space: pre-wrap; line-height: 1.35;
  }

  .inv-totals-table {
    width: 100%; border-collapse: collapse; font-size: 10.5px;
    border: 1px solid #cbd5e1; border-radius: 6px; overflow: hidden;
  }
  .inv-totals-table td { padding: 4px 8px; border-bottom: 1px solid #e2e8f0; }
  .inv-totals-table tr:last-child td { border-bottom: none; }
  .inv-grand-total { background: #0f172a !important; color: #ffffff !important; font-weight: 800; font-size: 12px; }
  .inv-grand-total td { padding: 6px 8px !important; color: #ffffff !important; }
  .inv-balance-row { background: #f1f5f9; font-weight: 700; }

  .inv-payments-table {
    width: 100%; border-collapse: collapse; font-size: 9.5px; margin-top: 4px;
  }
  .inv-payments-table th {
    background: #e2e8f0; padding: 3px 6px; font-weight: 700;
    text-align: left; color: #334155;
  }
  .inv-payments-table td { padding: 3px 6px; border-bottom: 1px solid #f1f5f9; }

  .inv-footer {
    border-top: 1px solid #cbd5e1; padding-top: 10px; margin-top: 8px;
    display: flex; justify-content: space-between; align-items: flex-end;
    page-break-inside: avoid; break-inside: avoid;
  }
  .inv-sign-block { text-align: right; min-width: 180px; }
  .inv-sign-company { font-size: 10px; font-weight: 700; color: #0f172a; margin-bottom: 35px; }
  .inv-sign-line {
    border-top: 1px solid #0f172a; padding-top: 3px;
    font-size: 9.5px; font-weight: 700; color: #0f172a; text-align: center;
  }
  .inv-declaration { font-size: 8.5px; color: #64748b; max-width: 320px; line-height: 1.3; }
`,v=({company:e,meta:t,status:n})=>(0,i.jsxs)(`div`,{className:`inv-header`,children:[(0,i.jsxs)(`div`,{className:`inv-brand`,children:[e.logoUrl?(0,i.jsx)(`img`,{src:e.logoUrl,alt:e.name,className:`inv-logo`}):(0,i.jsx)(`div`,{className:`inv-logo-fallback`,children:e.name.charAt(0)||`N`}),(0,i.jsxs)(`div`,{children:[(0,i.jsx)(`h1`,{className:`inv-company-name`,children:e.name}),(0,i.jsxs)(`div`,{className:`inv-company-details`,children:[e.addressLines.map((e,t)=>(0,i.jsx)(`div`,{children:e},t)),e.gstin&&(0,i.jsxs)(`div`,{children:[(0,i.jsx)(`strong`,{children:`GSTIN:`}),` `,e.gstin]}),e.pan&&(0,i.jsxs)(`div`,{children:[(0,i.jsx)(`strong`,{children:`PAN:`}),` `,e.pan]}),e.contact&&(0,i.jsx)(`div`,{children:e.contact}),e.website&&(0,i.jsx)(`div`,{children:e.website})]})]})]}),(0,i.jsxs)(`div`,{className:`inv-meta-box`,children:[(0,i.jsx)(`div`,{className:`inv-title`,children:t.typeTitle}),(0,i.jsxs)(`div`,{className:`inv-badge-status`,style:{color:n.color,backgroundColor:n.bg},children:[`● `,n.label]}),(0,i.jsx)(`table`,{className:`inv-meta-table`,children:(0,i.jsxs)(`tbody`,{children:[(0,i.jsxs)(`tr`,{children:[(0,i.jsx)(`td`,{className:`inv-meta-label`,children:`Invoice No:`}),(0,i.jsx)(`td`,{className:`inv-meta-val`,children:t.invoiceNo})]}),(0,i.jsxs)(`tr`,{children:[(0,i.jsx)(`td`,{className:`inv-meta-label`,children:`Invoice Date:`}),(0,i.jsx)(`td`,{className:`inv-meta-val`,children:t.invoiceDate})]}),t.dueDate&&(0,i.jsxs)(`tr`,{children:[(0,i.jsx)(`td`,{className:`inv-meta-label`,children:`Due Date:`}),(0,i.jsx)(`td`,{className:`inv-meta-val`,children:t.dueDate})]}),t.challanNo&&(0,i.jsxs)(`tr`,{children:[(0,i.jsx)(`td`,{className:`inv-meta-label`,children:`Challan No:`}),(0,i.jsx)(`td`,{className:`inv-meta-val`,children:t.challanNo})]}),t.poNo&&(0,i.jsxs)(`tr`,{children:[(0,i.jsx)(`td`,{className:`inv-meta-label`,children:`PO No:`}),(0,i.jsx)(`td`,{className:`inv-meta-val`,children:t.poNo})]})]})})]})]}),y=({billing:e,shipping:t})=>(0,i.jsxs)(`div`,{className:`inv-parties`,children:[(0,i.jsxs)(`div`,{className:`party-card`,children:[(0,i.jsx)(`div`,{className:`party-header`,children:`Billed To (Customer / Buyer)`}),(0,i.jsx)(`div`,{className:`party-name`,children:e.name}),(0,i.jsxs)(`div`,{className:`party-info`,children:[e.addressLines.map((e,t)=>(0,i.jsx)(`div`,{children:e},t)),e.phone&&(0,i.jsxs)(`div`,{children:[(0,i.jsx)(`strong`,{children:`Phone:`}),` `,e.phone]}),e.email&&(0,i.jsxs)(`div`,{children:[(0,i.jsx)(`strong`,{children:`Email:`}),` `,e.email]}),e.gstin&&(0,i.jsxs)(`div`,{children:[(0,i.jsx)(`strong`,{children:`GSTIN:`}),` `,e.gstin]}),e.pan&&(0,i.jsxs)(`div`,{children:[(0,i.jsx)(`strong`,{children:`PAN:`}),` `,e.pan]})]})]}),(0,i.jsxs)(`div`,{className:`party-card`,children:[(0,i.jsx)(`div`,{className:`party-header`,children:t.hasShipping?`Shipped To (Consignee)`:`Place of Supply & Transport`}),t.hasShipping?(0,i.jsxs)(`div`,{className:`party-info`,children:[(0,i.jsx)(`div`,{className:`party-name`,children:e.name}),t.addressLines.map((e,t)=>(0,i.jsx)(`div`,{children:e},t))]}):(0,i.jsxs)(`div`,{className:`party-info`,children:[(0,i.jsxs)(`div`,{children:[(0,i.jsx)(`strong`,{children:`Place of Supply:`}),` `,t.placeOfSupply]}),t.deliveryMode&&(0,i.jsxs)(`div`,{children:[(0,i.jsx)(`strong`,{children:`Delivery Mode:`}),` `,t.deliveryMode]}),t.ewayNo&&(0,i.jsxs)(`div`,{children:[(0,i.jsx)(`strong`,{children:`E-Way Bill:`}),` `,t.ewayNo]}),t.lrNo&&(0,i.jsxs)(`div`,{children:[(0,i.jsx)(`strong`,{children:`LR / RR No:`}),` `,t.lrNo]})]})]})]}),b=({items:e})=>(0,i.jsx)(`div`,{className:`inv-table-wrap`,children:(0,i.jsxs)(`table`,{className:`inv-items-table`,children:[(0,i.jsx)(`thead`,{children:(0,i.jsxs)(`tr`,{children:[(0,i.jsx)(`th`,{style:{width:`28px`},className:`col-center`,children:`#`}),(0,i.jsx)(`th`,{children:`Description of Goods / Services`}),(0,i.jsx)(`th`,{style:{width:`60px`},className:`col-center`,children:`HSN/SAC`}),(0,i.jsx)(`th`,{style:{width:`55px`},className:`col-right`,children:`Qty`}),(0,i.jsx)(`th`,{style:{width:`45px`},className:`col-center`,children:`Unit`}),(0,i.jsx)(`th`,{style:{width:`70px`},className:`col-right`,children:`Rate (₹)`}),(0,i.jsx)(`th`,{style:{width:`55px`},className:`col-right`,children:`Disc`}),(0,i.jsx)(`th`,{style:{width:`50px`},className:`col-center`,children:`GST %`}),(0,i.jsx)(`th`,{style:{width:`75px`},className:`col-right`,children:`Amount (₹)`})]})}),(0,i.jsx)(`tbody`,{children:e.length===0?(0,i.jsx)(`tr`,{children:(0,i.jsx)(`td`,{colSpan:9,className:`col-center`,style:{color:`#94a3b8`,padding:`16px`},children:`No line items on this invoice.`})}):e.map(e=>(0,i.jsxs)(`tr`,{children:[(0,i.jsx)(`td`,{className:`col-center`,children:e.idx}),(0,i.jsxs)(`td`,{children:[(0,i.jsx)(`div`,{className:`item-title`,children:e.name}),e.description&&(0,i.jsx)(`div`,{className:`item-desc`,children:e.description})]}),(0,i.jsx)(`td`,{className:`col-center`,style:{fontFamily:`monospace`},children:e.hsn}),(0,i.jsx)(`td`,{className:`col-right`,style:{fontVariantNumeric:`tabular-nums`,fontWeight:600},children:e.qty%1==0?e.qty:e.qty.toFixed(3)}),(0,i.jsx)(`td`,{className:`col-center`,style:{color:`#64748b`,textTransform:`uppercase`},children:e.uom}),(0,i.jsx)(`td`,{className:`col-right`,style:{fontVariantNumeric:`tabular-nums`},children:d(e.rate)}),(0,i.jsx)(`td`,{className:`col-right`,style:{fontVariantNumeric:`tabular-nums`},children:e.discount>0?d(e.discount):`-`}),(0,i.jsx)(`td`,{className:`col-center`,style:{fontVariantNumeric:`tabular-nums`},children:e.gstRate>0?`${e.gstRate}%`:`0%`}),(0,i.jsx)(`td`,{className:`col-right`,style:{fontVariantNumeric:`tabular-nums`,fontWeight:700},children:d(e.lineTotal)})]},e.idx))})]})}),x=({amountInWords:e,bank:t,payments:n,terms:r})=>(0,i.jsxs)(`div`,{children:[(0,i.jsxs)(`div`,{className:`inv-words-box`,children:[(0,i.jsx)(`div`,{className:`inv-words-title`,children:`Invoice Amount in Words`}),(0,i.jsx)(`div`,{className:`inv-words-text`,children:e})]}),t.hasDetails&&(0,i.jsxs)(`div`,{className:`inv-bank-box`,children:[(0,i.jsx)(`div`,{className:`inv-bank-title`,children:`Bank Payment Details`}),(0,i.jsxs)(`div`,{style:{fontSize:`9.5px`,color:`#334155`,lineHeight:1.4},children:[t.bankName&&(0,i.jsxs)(`div`,{children:[(0,i.jsx)(`strong`,{children:`Bank:`}),` `,t.bankName]}),t.accountNo&&(0,i.jsxs)(`div`,{children:[(0,i.jsx)(`strong`,{children:`A/C No:`}),` `,t.accountNo]}),t.ifsc&&(0,i.jsxs)(`div`,{children:[(0,i.jsx)(`strong`,{children:`IFSC:`}),` `,t.ifsc]}),t.branchName&&(0,i.jsxs)(`div`,{children:[(0,i.jsx)(`strong`,{children:`Branch:`}),` `,t.branchName]})]})]}),n.length>0&&(0,i.jsxs)(`div`,{className:`inv-bank-box`,children:[(0,i.jsx)(`div`,{className:`inv-bank-title`,children:`Payment History`}),(0,i.jsxs)(`table`,{className:`inv-payments-table`,children:[(0,i.jsx)(`thead`,{children:(0,i.jsxs)(`tr`,{children:[(0,i.jsx)(`th`,{children:`Date`}),(0,i.jsx)(`th`,{children:`Ref / Mode`}),(0,i.jsx)(`th`,{style:{textAlign:`right`},children:`Amount (₹)`})]})}),(0,i.jsx)(`tbody`,{children:n.map((e,t)=>(0,i.jsxs)(`tr`,{children:[(0,i.jsx)(`td`,{children:e.date}),(0,i.jsxs)(`td`,{children:[(0,i.jsx)(`span`,{style:{textTransform:`uppercase`,fontWeight:600},children:e.mode}),e.reference?` (${e.reference})`:``]}),(0,i.jsx)(`td`,{style:{textAlign:`right`,fontWeight:600},children:d(e.amount)})]},t))})]})]}),(0,i.jsxs)(`div`,{className:`inv-terms-box`,children:[(0,i.jsx)(`div`,{className:`inv-terms-title`,children:`Terms & Conditions`}),(0,i.jsx)(`div`,{className:`inv-terms-text`,children:r})]})]}),S=({totals:e})=>{let t=e;return(0,i.jsx)(`div`,{children:(0,i.jsx)(`table`,{className:`inv-totals-table`,children:(0,i.jsxs)(`tbody`,{children:[(0,i.jsxs)(`tr`,{children:[(0,i.jsx)(`td`,{style:{color:`#64748b`},children:`Taxable Amount:`}),(0,i.jsxs)(`td`,{style:{textAlign:`right`,fontWeight:600},children:[`₹`,d(t.taxableSubtotal)]})]}),t.discount>0&&(0,i.jsxs)(`tr`,{children:[(0,i.jsx)(`td`,{style:{color:`#64748b`},children:`Total Discount:`}),(0,i.jsxs)(`td`,{style:{textAlign:`right`,color:`#dc2626`,fontWeight:600},children:[`-₹`,d(t.discount)]})]}),t.cgst>0&&(0,i.jsxs)(`tr`,{children:[(0,i.jsx)(`td`,{style:{color:`#64748b`},children:`CGST:`}),(0,i.jsxs)(`td`,{style:{textAlign:`right`,fontWeight:600},children:[`₹`,d(t.cgst)]})]}),t.sgst>0&&(0,i.jsxs)(`tr`,{children:[(0,i.jsx)(`td`,{style:{color:`#64748b`},children:`SGST:`}),(0,i.jsxs)(`td`,{style:{textAlign:`right`,fontWeight:600},children:[`₹`,d(t.sgst)]})]}),t.igst>0&&(0,i.jsxs)(`tr`,{children:[(0,i.jsx)(`td`,{style:{color:`#64748b`},children:`IGST:`}),(0,i.jsxs)(`td`,{style:{textAlign:`right`,fontWeight:600},children:[`₹`,d(t.igst)]})]}),t.packing>0&&(0,i.jsxs)(`tr`,{children:[(0,i.jsx)(`td`,{style:{color:`#64748b`},children:`Packing & Forwarding:`}),(0,i.jsxs)(`td`,{style:{textAlign:`right`,fontWeight:600},children:[`₹`,d(t.packing)]})]}),t.tcsPercent>0&&(0,i.jsxs)(`tr`,{children:[(0,i.jsxs)(`td`,{style:{color:`#64748b`},children:[`TCS (`,t.tcsPercent,`%):`]}),(0,i.jsxs)(`td`,{style:{textAlign:`right`,fontWeight:600},children:[`₹`,d(t.tcs)]})]}),t.roundOff!==0&&(0,i.jsxs)(`tr`,{children:[(0,i.jsx)(`td`,{style:{color:`#64748b`},children:`Round Off:`}),(0,i.jsx)(`td`,{style:{textAlign:`right`,fontWeight:600},children:t.roundOff>0?`+₹${d(t.roundOff)}`:`-₹${d(Math.abs(t.roundOff))}`})]}),(0,i.jsxs)(`tr`,{className:`inv-grand-total`,children:[(0,i.jsx)(`td`,{children:`GRAND TOTAL:`}),(0,i.jsxs)(`td`,{style:{textAlign:`right`},children:[`₹`,d(t.grand)]})]}),(0,i.jsxs)(`tr`,{children:[(0,i.jsx)(`td`,{style:{color:`#16a34a`,fontWeight:600},children:`Amount Paid:`}),(0,i.jsxs)(`td`,{style:{textAlign:`right`,color:`#16a34a`,fontWeight:700},children:[`₹`,d(t.paid)]})]}),(0,i.jsxs)(`tr`,{className:`inv-balance-row`,children:[(0,i.jsx)(`td`,{style:{color:t.balance>0?`#dc2626`:`#16a34a`},children:`Balance Due:`}),(0,i.jsxs)(`td`,{style:{textAlign:`right`,color:t.balance>0?`#dc2626`:`#16a34a`,fontWeight:800},children:[`₹`,d(t.balance)]})]})]})})})},C=({companyName:e})=>(0,i.jsxs)(`div`,{className:`inv-footer`,children:[(0,i.jsxs)(`div`,{className:`inv-declaration`,children:[(0,i.jsx)(`div`,{children:(0,i.jsx)(`strong`,{children:`Declaration:`})}),`We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.`]}),(0,i.jsxs)(`div`,{className:`inv-sign-block`,children:[(0,i.jsxs)(`div`,{className:`inv-sign-company`,children:[`For `,e]}),(0,i.jsx)(`div`,{className:`inv-sign-line`,children:`Authorized Signatory`})]})]}),w=({invoice:e})=>{let t=(0,r.useMemo)(()=>e?g(e):null,[e]);return t?(0,i.jsxs)(`div`,{className:`a4-invoice-wrapper`,children:[(0,i.jsx)(`style`,{children:_}),(0,i.jsx)(v,{company:t.company,meta:t.meta,status:t.status}),(0,i.jsx)(y,{billing:t.billing,shipping:t.shipping}),(0,i.jsx)(b,{items:t.items}),(0,i.jsxs)(`div`,{className:`inv-bottom-section`,children:[(0,i.jsx)(x,{amountInWords:t.amountInWords,bank:t.bank,payments:t.payments,terms:t.terms}),(0,i.jsx)(S,{totals:t.totals})]}),(0,i.jsx)(C,{companyName:t.company.name})]}):null};export{w as t};