import React from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { FirelineProvider, useFireline } from './store/FirelineContext'
import { HybridProvider } from './store/HybridContext'
import { AppShell } from './components/layout/AppShell'
import { CommandCenter } from './pages/CommandCenter'
import { Forestverse } from './pages/Forestverse'
import { Flamecast } from './pages/Flamecast'
import { FireSimulation } from './pages/FireSimulation'
import { PriorityIQ } from './pages/PriorityIQ'
import { BlazeNav } from './pages/BlazeNav'
import { AquaGuard } from './pages/AquaGuard'
import { SafeWay } from './pages/SafeWay'
import { AlertX } from './pages/AlertX'
import { AgentControl } from './pages/AgentControl'
import { ResponsePlanCentre } from './pages/ResponsePlanCentre'
import { ScenarioAnalysis } from './pages/ScenarioAnalysis'
import { Afterburn } from './pages/Afterburn'
import { DataManagement } from './pages/DataManagement'
import { SystemSettings } from './pages/SystemSettings'
import { AdaptionAI } from './pages/AdaptionAI'
import { HybridSyncHub } from './pages/HybridSyncHub'
import { BlackoutIntel } from './pages/BlackoutIntel'
import { Firewall } from './pages/Firewall'
import { AirWatch } from './pages/AirWatch'
import { ResQAI } from './pages/ResQAI'
import { WhyAI } from './pages/WhyAI'

function PageRouter() {
  const { activePage } = useFireline()

  const renderPage = () => {
    switch (activePage) {
      case 'command-center':
        return <CommandCenter />
      case 'forestverse':
        return <Forestverse />
      case 'flamecast':
        return <Flamecast />
      case 'fire-simulation':
        return <FireSimulation />
      case 'priority-iq':
        return <PriorityIQ />
      case 'blazenav':
        return <BlazeNav />
      case 'aquaguard':
        return <AquaGuard />
      case 'safeway':
        return <SafeWay />
      case 'alertx':
        return <AlertX />
      case 'ai-agents':
        return <AgentControl />
      case 'response-plans':
        return <ResponsePlanCentre />
      case 'scenario-analysis':
        return <ScenarioAnalysis />
      case 'afterburn':
        return <Afterburn />
      case 'data-management':
        return <DataManagement />
      case 'adaption-ai':
        return <AdaptionAI />
      case 'hybrid-sync':
        return <HybridSyncHub />
      case 'blackout-intel':
        return <BlackoutIntel />
      case 'firewall':
        return <Firewall />
      case 'airwatch':
        return <AirWatch />
      case 'resq-ai':
        return <ResQAI />
      case 'why-ai':
        return <WhyAI />
      case 'system-settings':
        return <SystemSettings />
      default:
        return <CommandCenter />
    }
  }

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={activePage}
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.14, ease: 'easeOut' }}
      >
        {renderPage()}
      </motion.div>
    </AnimatePresence>
  )
}

export function App() {
  return (
    <FirelineProvider>
      <HybridProvider>
        <AppShell>
          <PageRouter />
        </AppShell>
      </HybridProvider>
    </FirelineProvider>
  )
}

export default App
