import Overview from './Overview'
import Outbound from './outbound/Outbound'
import Crm from './crm/Crm'

// Tiny client-side route switch. No react-router needed.
// /crm/*      -> CRM (contacts, companies, deals, tasks)
// /outbound/* -> Outbound
// everything else -> Overview.
function App() {
    const path = window.location.pathname
    if (path === '/crm' || path.startsWith('/crm/')) return <Crm />
    if (path === '/outbound' || path.startsWith('/outbound/')) return <Outbound />
    return <Overview />
}

export default App
