import{r as e}from"./rolldown-runtime-hePW80VL.js";import{k as t}from"./vendor-charts-DUlXSztY.js";import{t as n}from"./vendor-react-Dj22nCej.js";var r=e(t(),1),i=n();function a(e){let t=Number(e||0);return new Intl.NumberFormat(`en-IN`,{minimumFractionDigits:2,maximumFractionDigits:2}).format(Number.isFinite(t)?t:0)}function o(e){if(!e)return`—`;try{let t=new Date(e);return isNaN(t.getTime())?e:t.toLocaleDateString(`en-IN`,{day:`2-digit`,month:`short`,year:`numeric`})}catch{return e}}function s(e){let t=[``,`One`,`Two`,`Three`,`Four`,`Five`,`Six`,`Seven`,`Eight`,`Nine`],n=[`Ten`,`Eleven`,`Twelve`,`Thirteen`,`Fourteen`,`Fifteen`,`Sixteen`,`Seventeen`,`Eighteen`,`Nineteen`],r=[``,``,`Twenty`,`Thirty`,`Forty`,`Fifty`,`Sixty`,`Seventy`,`Eighty`,`Ninety`];function i(e){if(e===0)return``;let i=Math.floor(e/100),a=e%100,o=``;if(i>0&&(o+=t[i]+` Hundred `),a===0)return o.trim();if(a<10)o+=t[a];else if(a<20)o+=n[a-10];else{let e=Math.floor(a/10),n=a%10;o+=r[e],n>0&&(o+=` `+t[n])}return o.trim()}if(e===0)return`Zero Rupees Only`;let a=Math.floor(e),o=Math.round((e-a)*100),s=``,c=a,l=[];for(;c>0;)l.push(c%1e3),c=Math.floor(c/1e3);for(let e=0;e<l.length;e++)if(l[e]>0){let t=i(l[e]);e===1?t+=` Thousand`:e===2?t+=` Lakh`:e===3&&(t+=` Crore`),s=t+` `+s}return s=s.trim()+` Rupees`,o>0&&(s+=` and `+i(o)+` Paise`),s+` Only`}function c({invoice:e}){let t=e=>Number(e)||0,n=e.company||{},r=e.branch,c=r?.name?`${n.name||`RAPTOR ENTERPRISE`} - ${r.name}`:n.name||`RAPTOR ENTERPRISE`,l=r?.address||n.address||``,u=n.city||``,d=n.state||``,f=r?.phone||n.phone||``,p=r?.email||n.email||``,m=n.gstin||``,h=n.pan||``,g=e.customer||{},_=g.name||e.customer_name||`Cash Customer`,v=g.address||e.customer_address||``,y=g.phone||e.phone_no||``,b=g.email||``,x=g.gstin||e.gstin||``,S=g.pan||e.pan||``,C=e.ship_to||e.shipping_address||v,w=(e.items??[]).map((e,n)=>{let r=e,i=r.product?.name||r.product_name||`Item #${n+1}`,a=r.description||``,o=r.product?.hsn_sac_code||r.hsn_code||r.hsn_sac_code||`—`,s=t(r.quantity??r.qty??1),c=(r.uom||r.unit||r.product?.uom||r.product?.unit||`NOS`).toUpperCase(),l=t(r.unit_price??r.price??0),u=t(r.discount_percent??0),d=s*l,f=t(r.discount_amount)||d*u/100,p=d-f,m=t(r.igst_percent??r.tax_rate??r.gst_slab??0),h=t(r.cgst_amount)||(m>0?m/2*p/100:0),g=t(r.sgst_amount)||(m>0?m/2*p/100:0),_=h+g,v=t(r.total)||p+_;return{idx:n+1,name:i,desc:a,hsn:o,qty:s,uom:c,rate:l,discAmt:f,taxable:p,gstRate:m,cgst:h,sgst:g,lineTotal:v}}),T=w.reduce((e,t)=>e+t.taxable,0),E=w.reduce((e,t)=>e+t.cgst,0),D=w.reduce((e,t)=>e+t.sgst,0),O=w.reduce((e,t)=>e+t.discAmt,0),k=t(e.packing_charges),A=t(e.shipping_charges),j=t(e.round_off),M=E+D,N=t(e.total_amount)||T+M+k+A+j,P=t(e.payment_received??e.payments?.reduce((e,n)=>e+t(n.amount),0)),F=Math.max(0,N-P),I=F<=.01,L=I?{label:`PAID`,bg:`#dcfce7`,text:`#15803d`,border:`#bbf7d0`}:P>0&&!I?{label:`PARTIAL`,bg:`#fef3c7`,text:`#b45309`,border:`#fde68a`}:{label:`DUE`,bg:`#fee2e2`,text:`#b91c1c`,border:`#fecaca`},R=s(N),z={};w.forEach(e=>{let t=e.hsn||`—`;z[t]||(z[t]={hsn:t,taxable:0,cgst:0,sgst:0,total:0}),z[t].taxable+=e.taxable,z[t].cgst+=e.cgst,z[t].sgst+=e.sgst,z[t].total+=e.cgst+e.sgst});let B=Object.values(z);return(0,i.jsxs)(`div`,{className:`a4-sheet`,children:[(0,i.jsxs)(`div`,{className:`header-box`,children:[(0,i.jsxs)(`div`,{className:`brand-col`,children:[(0,i.jsx)(`div`,{className:`brand-title`,children:c}),(0,i.jsxs)(`div`,{className:`brand-subtitle`,children:[l,u?`, ${u}`:``,d?`, ${d}`:``]}),(0,i.jsxs)(`div`,{className:`meta-row`,children:[f&&(0,i.jsxs)(`span`,{children:[(0,i.jsx)(`strong`,{children:`Tel:`}),` `,f]}),p&&(0,i.jsxs)(`span`,{children:[(0,i.jsx)(`strong`,{children:`Email:`}),` `,p]})]}),(0,i.jsxs)(`div`,{className:`meta-row`,children:[m&&(0,i.jsxs)(`span`,{children:[(0,i.jsx)(`strong`,{children:`GSTIN:`}),` `,m]}),h&&(0,i.jsxs)(`span`,{children:[(0,i.jsx)(`strong`,{children:`PAN:`}),` `,h]})]})]}),(0,i.jsxs)(`div`,{className:`doc-col`,children:[(0,i.jsx)(`div`,{className:`doc-pill`,children:`TAX INVOICE`}),(0,i.jsx)(`div`,{className:`status-pill`,style:{backgroundColor:L.bg,color:L.text,borderColor:L.border},children:L.label}),(0,i.jsx)(`table`,{className:`meta-grid`,children:(0,i.jsxs)(`tbody`,{children:[(0,i.jsxs)(`tr`,{children:[(0,i.jsx)(`td`,{className:`meta-k`,children:`Invoice No:`}),(0,i.jsx)(`td`,{className:`meta-v`,children:e.invoice_no})]}),(0,i.jsxs)(`tr`,{children:[(0,i.jsx)(`td`,{className:`meta-k`,children:`Invoice Date:`}),(0,i.jsx)(`td`,{className:`meta-v`,children:o(e.invoice_date||e.created_at)})]}),e.due_date&&(0,i.jsxs)(`tr`,{children:[(0,i.jsx)(`td`,{className:`meta-k`,children:`Due Date:`}),(0,i.jsx)(`td`,{className:`meta-v`,children:o(e.due_date)})]}),e.po_no&&(0,i.jsxs)(`tr`,{children:[(0,i.jsx)(`td`,{className:`meta-k`,children:`PO No / Ref:`}),(0,i.jsx)(`td`,{className:`meta-v`,children:e.po_no})]}),e.challan_no&&(0,i.jsxs)(`tr`,{children:[(0,i.jsx)(`td`,{className:`meta-k`,children:`Challan No:`}),(0,i.jsx)(`td`,{className:`meta-v`,children:e.challan_no})]}),(0,i.jsxs)(`tr`,{children:[(0,i.jsx)(`td`,{className:`meta-k`,children:`Place of Supply:`}),(0,i.jsx)(`td`,{className:`meta-v`,children:e.place_of_supply||d||`Bihar`})]})]})})]})]}),(0,i.jsxs)(`div`,{className:`parties-grid`,children:[(0,i.jsxs)(`div`,{className:`party-box`,children:[(0,i.jsx)(`div`,{className:`party-head`,children:`BILLED TO (BUYER)`}),(0,i.jsx)(`div`,{className:`party-name`,children:_}),v&&(0,i.jsx)(`div`,{className:`party-line`,children:v}),(0,i.jsxs)(`div`,{className:`party-meta`,children:[y&&(0,i.jsxs)(`div`,{children:[(0,i.jsx)(`strong`,{children:`Phone:`}),` `,y]}),b&&(0,i.jsxs)(`div`,{children:[(0,i.jsx)(`strong`,{children:`Email:`}),` `,b]}),x&&(0,i.jsxs)(`div`,{children:[(0,i.jsx)(`strong`,{children:`GSTIN:`}),` `,x]}),S&&(0,i.jsxs)(`div`,{children:[(0,i.jsx)(`strong`,{children:`PAN:`}),` `,S]})]})]}),(0,i.jsxs)(`div`,{className:`party-box`,children:[(0,i.jsx)(`div`,{className:`party-head`,children:`SHIPPED TO (CONSIGNEE / SITE)`}),(0,i.jsx)(`div`,{className:`party-name`,children:e.contact_person||_}),(0,i.jsx)(`div`,{className:`party-line`,children:C||`Same as billing address`}),(0,i.jsxs)(`div`,{className:`party-meta`,children:[e.delivery_mode&&(0,i.jsxs)(`div`,{children:[(0,i.jsx)(`strong`,{children:`Mode:`}),` `,e.delivery_mode]}),e.lr_no&&(0,i.jsxs)(`div`,{children:[(0,i.jsx)(`strong`,{children:`LR / Transporter:`}),` `,e.lr_no]}),e.eway_no&&(0,i.jsxs)(`div`,{children:[(0,i.jsx)(`strong`,{children:`E-Way Bill:`}),` `,e.eway_no]})]})]})]}),(0,i.jsx)(`div`,{className:`table-wrap`,children:(0,i.jsxs)(`table`,{className:`items-table`,children:[(0,i.jsx)(`thead`,{children:(0,i.jsxs)(`tr`,{children:[(0,i.jsx)(`th`,{style:{width:`28px`},className:`tc`,children:`#`}),(0,i.jsx)(`th`,{className:`tl`,children:`Item Description & Specifications`}),(0,i.jsx)(`th`,{style:{width:`68px`},className:`tc`,children:`HSN/SAC`}),(0,i.jsx)(`th`,{style:{width:`48px`},className:`tr`,children:`Qty`}),(0,i.jsx)(`th`,{style:{width:`42px`},className:`tc`,children:`Unit`}),(0,i.jsx)(`th`,{style:{width:`68px`},className:`tr`,children:`Rate (₹)`}),(0,i.jsx)(`th`,{style:{width:`50px`},className:`tr`,children:`Disc`}),(0,i.jsx)(`th`,{style:{width:`68px`},className:`tr`,children:`Taxable (₹)`}),(0,i.jsx)(`th`,{style:{width:`48px`},className:`tc`,children:`GST %`}),(0,i.jsx)(`th`,{style:{width:`80px`},className:`tr`,children:`Total (₹)`})]})}),(0,i.jsx)(`tbody`,{children:w.map(e=>(0,i.jsxs)(`tr`,{children:[(0,i.jsx)(`td`,{className:`tc`,children:e.idx}),(0,i.jsxs)(`td`,{className:`tl`,children:[(0,i.jsx)(`div`,{className:`item-name`,children:e.name}),e.desc&&(0,i.jsx)(`div`,{className:`item-sub`,children:e.desc})]}),(0,i.jsx)(`td`,{className:`tc font-mono`,children:e.hsn}),(0,i.jsx)(`td`,{className:`tr font-num`,children:e.qty}),(0,i.jsx)(`td`,{className:`tc`,children:e.uom}),(0,i.jsx)(`td`,{className:`tr font-num`,children:a(e.rate)}),(0,i.jsx)(`td`,{className:`tr font-num`,children:e.discAmt>0?a(e.discAmt):`—`}),(0,i.jsx)(`td`,{className:`tr font-num`,children:a(e.taxable)}),(0,i.jsx)(`td`,{className:`tc`,children:e.gstRate>0?`${e.gstRate}%`:`0%`}),(0,i.jsx)(`td`,{className:`tr font-num font-bold`,children:a(e.lineTotal)})]},e.idx))})]})}),(0,i.jsxs)(`div`,{className:`bottom-layout`,children:[(0,i.jsxs)(`div`,{className:`left-col`,children:[(0,i.jsxs)(`div`,{className:`card-box`,children:[(0,i.jsx)(`div`,{className:`card-title`,children:`AMOUNT IN WORDS`}),(0,i.jsxs)(`div`,{className:`words-content`,children:[`Indian Rupee `,R]})]}),B.length>0&&(0,i.jsxs)(`div`,{className:`card-box`,children:[(0,i.jsx)(`div`,{className:`card-title`,children:`GST SUMMARY BREAKDOWN`}),(0,i.jsxs)(`table`,{className:`mini-table`,children:[(0,i.jsx)(`thead`,{children:(0,i.jsxs)(`tr`,{children:[(0,i.jsx)(`th`,{children:`HSN/SAC`}),(0,i.jsx)(`th`,{className:`tr`,children:`Taxable (₹)`}),(0,i.jsx)(`th`,{className:`tr`,children:`CGST (₹)`}),(0,i.jsx)(`th`,{className:`tr`,children:`SGST (₹)`}),(0,i.jsx)(`th`,{className:`tr`,children:`Total Tax`})]})}),(0,i.jsx)(`tbody`,{children:B.map((e,t)=>(0,i.jsxs)(`tr`,{children:[(0,i.jsx)(`td`,{className:`font-mono`,children:e.hsn}),(0,i.jsx)(`td`,{className:`tr font-num`,children:a(e.taxable)}),(0,i.jsx)(`td`,{className:`tr font-num`,children:a(e.cgst)}),(0,i.jsx)(`td`,{className:`tr font-num`,children:a(e.sgst)}),(0,i.jsx)(`td`,{className:`tr font-num font-bold`,children:a(e.total)})]},t))})]})]}),n.bank_name&&(0,i.jsxs)(`div`,{className:`card-box`,children:[(0,i.jsx)(`div`,{className:`card-title`,children:`BANK REMITTANCE DETAILS`}),(0,i.jsxs)(`div`,{className:`bank-meta`,children:[(0,i.jsxs)(`div`,{children:[(0,i.jsx)(`strong`,{children:`Bank Name:`}),` `,n.bank_name]}),n.bank_account_no&&(0,i.jsxs)(`div`,{children:[(0,i.jsx)(`strong`,{children:`Account No:`}),` `,n.bank_account_no]}),n.bank_ifsc&&(0,i.jsxs)(`div`,{children:[(0,i.jsx)(`strong`,{children:`IFSC Code:`}),` `,n.bank_ifsc]}),n.bank_branch&&(0,i.jsxs)(`div`,{children:[(0,i.jsx)(`strong`,{children:`Branch:`}),` `,n.bank_branch]}),n.bank_account_name&&(0,i.jsxs)(`div`,{children:[(0,i.jsx)(`strong`,{children:`Beneficiary:`}),` `,n.bank_account_name]})]})]}),(0,i.jsxs)(`div`,{className:`card-box`,children:[(0,i.jsx)(`div`,{className:`card-title`,children:`TERMS & CONDITIONS`}),(0,i.jsx)(`div`,{className:`terms-content`,children:e.terms_detail||e.document_note||`1. Goods once sold will not be returned without prior written authorization.
2. Interest @ 18% p.a. will be levied on overdue payments.
3. Subject to jurisdiction of local district courts only.`})]})]}),(0,i.jsxs)(`div`,{className:`right-col`,children:[(0,i.jsx)(`table`,{className:`totals-table`,children:(0,i.jsxs)(`tbody`,{children:[(0,i.jsxs)(`tr`,{children:[(0,i.jsx)(`td`,{className:`tot-k`,children:`Taxable Subtotal:`}),(0,i.jsxs)(`td`,{className:`tot-v`,children:[`₹`,a(T)]})]}),O>0&&(0,i.jsxs)(`tr`,{children:[(0,i.jsx)(`td`,{className:`tot-k text-rose`,children:`Total Discount:`}),(0,i.jsxs)(`td`,{className:`tot-v text-rose`,children:[`-₹`,a(O)]})]}),E>0&&(0,i.jsxs)(`tr`,{children:[(0,i.jsx)(`td`,{className:`tot-k`,children:`CGST:`}),(0,i.jsxs)(`td`,{className:`tot-v`,children:[`₹`,a(E)]})]}),D>0&&(0,i.jsxs)(`tr`,{children:[(0,i.jsx)(`td`,{className:`tot-k`,children:`SGST:`}),(0,i.jsxs)(`td`,{className:`tot-v`,children:[`₹`,a(D)]})]}),k>0&&(0,i.jsxs)(`tr`,{children:[(0,i.jsx)(`td`,{className:`tot-k`,children:`Packing & Freight:`}),(0,i.jsxs)(`td`,{className:`tot-v`,children:[`₹`,a(k)]})]}),A>0&&(0,i.jsxs)(`tr`,{children:[(0,i.jsx)(`td`,{className:`tot-k`,children:`Shipping / Delivery:`}),(0,i.jsxs)(`td`,{className:`tot-v`,children:[`₹`,a(A)]})]}),j!==0&&(0,i.jsxs)(`tr`,{children:[(0,i.jsx)(`td`,{className:`tot-k`,children:`Round Off:`}),(0,i.jsx)(`td`,{className:`tot-v`,children:j>0?`+₹${a(j)}`:`-₹${a(Math.abs(j))}`})]}),(0,i.jsxs)(`tr`,{className:`grand-row`,children:[(0,i.jsx)(`td`,{className:`tot-k`,children:`GRAND TOTAL:`}),(0,i.jsxs)(`td`,{className:`tot-v`,children:[`₹`,a(N)]})]}),P>0&&(0,i.jsxs)(i.Fragment,{children:[(0,i.jsxs)(`tr`,{className:`paid-row`,children:[(0,i.jsx)(`td`,{className:`tot-k`,children:`Amount Received:`}),(0,i.jsxs)(`td`,{className:`tot-v`,children:[`₹`,a(P)]})]}),(0,i.jsxs)(`tr`,{className:`balance-row`,children:[(0,i.jsx)(`td`,{className:`tot-k`,children:`Balance Due:`}),(0,i.jsxs)(`td`,{className:`tot-v`,children:[`₹`,a(F)]})]})]})]})}),(0,i.jsxs)(`div`,{className:`sign-card`,children:[(0,i.jsxs)(`div`,{className:`sign-head`,children:[`For `,c]}),(0,i.jsx)(`div`,{className:`sign-space`}),(0,i.jsx)(`div`,{className:`sign-line`,children:`Authorised Signatory`})]})]})]}),(0,i.jsxs)(`div`,{className:`sheet-footer`,children:[(0,i.jsx)(`span`,{children:`This is a Computer Generated Tax Invoice`}),(0,i.jsx)(`span`,{children:`•`}),(0,i.jsx)(`span`,{children:`RaptorERP Enterprise Logistics & Distribution`})]})]})}var l=({invoices:e,onReady:t})=>{let n=(0,r.useRef)(null);return(0,r.useEffect)(()=>{if(!e.length)return;let n=setTimeout(()=>{window.print(),t?.()},450);return()=>clearTimeout(n)},[e,t]),(0,i.jsxs)(`div`,{ref:n,className:`bulk-a4-invoice-container`,children:[e.map(e=>(0,i.jsx)(c,{invoice:e},e.id)),(0,i.jsx)(`style`,{children:`
        /* Screen preview styling */
        .bulk-a4-invoice-container {
          display: none;
        }

        @media print {
          @page {
            size: A4 portrait;
            margin: 6mm 8mm 8mm 8mm;
          }

          *, *::before, *::after {
            box-sizing: border-box !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }

          html, body {
            margin: 0 !important;
            padding: 0 !important;
            background: #ffffff !important;
          }

          body * {
            visibility: hidden !important;
          }

          .bulk-a4-invoice-container, .bulk-a4-invoice-container * {
            visibility: visible !important;
          }

          .bulk-a4-invoice-container {
            display: block !important;
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            background: #ffffff !important;
          }

          .a4-sheet {
            width: 100% !important;
            max-width: 210mm !important;
            min-height: 285mm !important;
            margin: 0 auto !important;
            padding: 6mm 8mm !important;
            box-sizing: border-box !important;
            background: #ffffff !important;
            color: #0f172a !important;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif !important;
            font-size: 9.5px !important;
            line-height: 1.35 !important;
            page-break-after: always !important;
            break-after: page !important;
            page-break-inside: avoid !important;
            break-inside: avoid !important;
          }

          .a4-sheet:last-child {
            page-break-after: auto !important;
            break-after: auto !important;
          }

          .header-box {
            display: flex !important;
            justify-content: space-between !important;
            align-items: flex-start !important;
            border-bottom: 2px solid #0f172a !important;
            padding-bottom: 8px !important;
            margin-bottom: 8px !important;
          }

          .brand-col {
            max-width: 58% !important;
          }

          .brand-title {
            font-size: 17px !important;
            font-weight: 800 !important;
            color: #0f172a !important;
            text-transform: uppercase !important;
            letter-spacing: -0.3px !important;
            margin-bottom: 2px !important;
          }

          .brand-subtitle {
            font-size: 9px !important;
            color: #475569 !important;
            line-height: 1.3 !important;
            margin-bottom: 3px !important;
          }

          .meta-row {
            font-size: 8.5px !important;
            color: #334155 !important;
            display: flex !important;
            gap: 12px !important;
            margin-top: 1.5px !important;
          }

          .doc-col {
            text-align: right !important;
            min-width: 200px !important;
          }

          .doc-pill {
            display: inline-block !important;
            background: #0f172a !important;
            color: #ffffff !important;
            font-weight: 800 !important;
            font-size: 12px !important;
            letter-spacing: 0.8px !important;
            padding: 2.5px 10px !important;
            border-radius: 4px !important;
            text-transform: uppercase !important;
            margin-bottom: 3px !important;
          }

          .status-pill {
            display: inline-block !important;
            font-size: 8px !important;
            font-weight: 700 !important;
            padding: 1px 6px !important;
            border-radius: 3px !important;
            border: 1px solid transparent !important;
            margin-left: 6px !important;
            vertical-align: middle !important;
          }

          .meta-grid {
            margin-left: auto !important;
            border-collapse: collapse !important;
            font-size: 9px !important;
            margin-top: 3px !important;
          }

          .meta-k {
            color: #64748b !important;
            padding: 1px 6px 1px 0 !important;
            text-align: right !important;
            font-weight: 500 !important;
          }

          .meta-v {
            color: #0f172a !important;
            padding: 1px 0 !important;
            text-align: right !important;
            font-weight: 700 !important;
          }

          .parties-grid {
            display: grid !important;
            grid-template-columns: 1fr 1fr !important;
            gap: 8px !important;
            margin-bottom: 8px !important;
          }

          .party-box {
            border: 1px solid #cbd5e1 !important;
            border-radius: 4px !important;
            padding: 6px 8px !important;
            background: #f8fafc !important;
          }

          .party-head {
            font-size: 8.5px !important;
            font-weight: 800 !important;
            color: #475569 !important;
            text-transform: uppercase !important;
            border-bottom: 1px solid #e2e8f0 !important;
            padding-bottom: 2px !important;
            margin-bottom: 3px !important;
            letter-spacing: 0.4px !important;
          }

          .party-name {
            font-size: 11px !important;
            font-weight: 700 !important;
            color: #0f172a !important;
            margin-bottom: 2px !important;
          }

          .party-line {
            font-size: 8.5px !important;
            color: #475569 !important;
            margin-bottom: 3px !important;
            line-height: 1.25 !important;
          }

          .party-meta {
            font-size: 8.5px !important;
            color: #334155 !important;
            line-height: 1.3 !important;
          }

          .table-wrap {
            margin-bottom: 8px !important;
          }

          table.items-table {
            width: 100% !important;
            border-collapse: collapse !important;
            font-size: 8.5px !important;
          }

          table.items-table thead {
            display: table-header-group !important;
          }

          table.items-table th {
            background: #0f172a !important;
            color: #ffffff !important;
            font-weight: 700 !important;
            font-size: 8px !important;
            text-transform: uppercase !important;
            letter-spacing: 0.3px !important;
            padding: 5px 4px !important;
            border: 1px solid #0f172a !important;
          }

          table.items-table td {
            padding: 4px 4px !important;
            border: 1px solid #cbd5e1 !important;
            vertical-align: top !important;
          }

          table.items-table tbody tr:nth-child(even) {
            background: #f8fafc !important;
          }

          .tc { text-align: center !important; }
          .tl { text-align: left !important; }
          .tr { text-align: right !important; }
          .font-mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace !important; }
          .font-num { font-variant-numeric: tabular-nums !important; }

          .item-name {
            font-weight: 700 !important;
            color: #0f172a !important;
            font-size: 9px !important;
          }

          .item-sub {
            font-size: 8px !important;
            color: #64748b !important;
            margin-top: 1px !important;
          }

          .bottom-layout {
            display: grid !important;
            grid-template-columns: 1.2fr 0.8fr !important;
            gap: 8px !important;
            page-break-inside: avoid !important;
            break-inside: avoid !important;
            margin-bottom: 6px !important;
          }

          .card-box {
            border: 1px solid #cbd5e1 !important;
            border-radius: 4px !important;
            padding: 5px 7px !important;
            margin-bottom: 5px !important;
            background: #ffffff !important;
          }

          .card-title {
            font-size: 8px !important;
            font-weight: 800 !important;
            color: #475569 !important;
            text-transform: uppercase !important;
            border-bottom: 1px solid #e2e8f0 !important;
            padding-bottom: 2px !important;
            margin-bottom: 3px !important;
            letter-spacing: 0.3px !important;
          }

          .words-content {
            font-size: 8.5px !important;
            font-weight: 700 !important;
            color: #0f172a !important;
            font-style: italic !important;
          }

          .mini-table {
            width: 100% !important;
            border-collapse: collapse !important;
            font-size: 8px !important;
          }

          .mini-table th {
            text-align: left !important;
            color: #64748b !important;
            padding: 2px 3px !important;
            border-bottom: 1px solid #e2e8f0 !important;
            font-weight: 600 !important;
          }

          .mini-table td {
            padding: 2px 3px !important;
            border-bottom: 1px solid #f1f5f9 !important;
          }

          .bank-meta {
            font-size: 8px !important;
            color: #334155 !important;
            line-height: 1.35 !important;
          }

          .terms-content {
            font-size: 7.5px !important;
            color: #475569 !important;
            white-space: pre-wrap !important;
            line-height: 1.3 !important;
          }

          .totals-table {
            width: 100% !important;
            border-collapse: collapse !important;
            font-size: 9px !important;
            border: 1px solid #cbd5e1 !important;
            border-radius: 4px !important;
            margin-bottom: 6px !important;
          }

          .totals-table td {
            padding: 3px 6px !important;
            border-bottom: 1px solid #f1f5f9 !important;
          }

          .tot-k {
            color: #64748b !important;
          }

          .tot-v {
            text-align: right !important;
            font-weight: 600 !important;
            font-variant-numeric: tabular-nums !important;
          }

          .text-rose { color: #dc2626 !important; }

          .grand-row {
            background: #0f172a !important;
            color: #ffffff !important;
            font-weight: 800 !important;
            font-size: 10px !important;
          }

          .grand-row td {
            color: #ffffff !important;
            padding: 4px 6px !important;
            border: none !important;
          }

          .paid-row td {
            color: #16a34a !important;
            font-weight: 700 !important;
          }

          .balance-row td {
            color: #dc2626 !important;
            font-weight: 800 !important;
            background: #fef2f2 !important;
          }

          .sign-card {
            border: 1px solid #cbd5e1 !important;
            border-radius: 4px !important;
            padding: 6px 8px !important;
            text-align: right !important;
            background: #fafafa !important;
          }

          .sign-head {
            font-size: 8.5px !important;
            font-weight: 700 !important;
            color: #0f172a !important;
          }

          .sign-space {
            height: 34px !important;
          }

          .sign-line {
            font-size: 8px !important;
            font-style: italic !important;
            color: #475569 !important;
            border-top: 1px dashed #94a3b8 !important;
            display: inline-block !important;
            padding-top: 2px !important;
            min-width: 140px !important;
          }

          .sheet-footer {
            display: flex !important;
            justify-content: center !important;
            gap: 8px !important;
            font-size: 7.5px !important;
            color: #94a3b8 !important;
            margin-top: 6px !important;
            text-align: center !important;
            border-top: 1px solid #f1f5f9 !important;
            padding-top: 4px !important;
          }
        }
      `})]})},u=({invoice:e,onReady:t})=>((0,r.useEffect)(()=>{if(!e)return;let n=setTimeout(()=>{window.print(),t?.()},400);return()=>clearTimeout(n)},[e,t]),e?(0,i.jsx)(l,{invoices:[e],onReady:t}):null);export{l as n,u as t};