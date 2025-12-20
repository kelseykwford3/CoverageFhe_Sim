import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-src';

interface NodeData {
  id: string;
  name: string;
  xCoord: number;
  yCoord: number;
  signalStrength: number;
  timestamp: number;
  creator: string;
  publicValue1: number;
  publicValue2: number;
  isVerified?: boolean;
  decryptedValue?: number;
  encryptedValueHandle?: string;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [nodes, setNodes] = useState<NodeData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingNode, setCreatingNode] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending", 
    message: "" 
  });
  const [newNodeData, setNewNodeData] = useState({ name: "", x: "", y: "", signal: "" });
  const [selectedNode, setSelectedNode] = useState<NodeData | null>(null);
  const [decryptedData, setDecryptedData] = useState<{ x: number | null; y: number | null; signal: number | null }>({ x: null, y: null, signal: null });
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [showConnectPrompt, setShowConnectPrompt] = useState(false);
  const [coverageData, setCoverageData] = useState<number[][]>(Array(20).fill(0).map(() => Array(20).fill(0)));
  const [revenueData, setRevenueData] = useState<number[][]>(Array(20).fill(0).map(() => Array(20).fill(0)));
  const [hoveredCell, setHoveredCell] = useState<{x: number, y: number} | null>(null);

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting} = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) return;
      if (isInitialized) return;
      if (fhevmInitializing) return;
      try {
        setFhevmInitializing(true);
        await initialize();
      } catch (error) {
        console.error('Failed to initialize FHEVM:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed" 
        });
        setTimeout(() => setTransaction, 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };
    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };
    loadDataAndContract();
  }, [isConnected]);

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        console.warn('No contract available');
        setNodes([]);
        return;
      }
      const businessIds = await contract.getAllBusinessIds();
      const nodesList: NodeData[] = [];
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          nodesList.push({
            id: businessId,
            name: businessData.name,
            xCoord: Number(businessData.publicValue1) || 0,
            yCoord: Number(businessData.publicValue2) || 0,
            signalStrength: 0,
            timestamp: Number(businessData.timestamp),
            creator: businessData.creator,
            publicValue1: Number(businessData.publicValue1) || 0,
            publicValue2: Number(businessData.publicValue2) || 0,
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0
          });
        } catch (e) {
          console.error('Error loading business data:', e);
        }
      }
      setNodes(nodesList);
      updateCoverageAndRevenue(nodesList);
    } catch (e) {
      console.error('Failed to load data from blockchain:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load data" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setNodes([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const updateCoverageAndRevenue = (nodeList: NodeData[]) => {
    const newCoverage = Array(20).fill(0).map(() => Array(20).fill(0));
    const newRevenue = Array(20).fill(0).map(() => Array(20).fill(0));
    nodeList.forEach(node => {
      for (let x = 0; x < 20; x++) {
        for (let y = 0; y < 20; y++) {
          const distance = Math.sqrt(Math.pow(x - node.xCoord, 2) + Math.pow(y - node.yCoord, 2));
          const signal = Math.max(0, 100 - distance * 10);
          newCoverage[x][y] += signal;
          newRevenue[x][y] += signal * 0.5;
        }
      }
    });
    setCoverageData(newCoverage);
    setRevenueData(newRevenue);
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to create" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    if (!isInitialized || fhevmInitializing) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Wait for FHEVM initialization" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    setShowCreateModal(true);
  };

  const createNode = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    setCreatingNode(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating node with FHE..." });
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract");
      const signalValue = parseInt(newNodeData.signal) || 0;
      const businessId = `node-${Date.now()}`;
      const encryptedResult = await encrypt(contractAddress, address, signalValue);
      const tx = await contract.createBusinessData(
        businessId,
        newNodeData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        parseInt(newNodeData.x) || 0,
        parseInt(newNodeData.y) || 0,
        "DePIN Node"
      );
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting for transaction..." });
      await tx.wait();
      setTransactionStatus({ visible: true, status: "success", message: "Node created!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      await loadData();
      setShowCreateModal(false);
      setNewNodeData({ name: "", x: "", y: "", signal: "" });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Submission failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingNode(false); 
    }
  };

  const handleDecryptClick = async (businessId: string) => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to decrypt" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    return await decryptData(businessId);
  };

  const decryptData = async (businessId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    setIsDecrypting(true);
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      const businessData = await contractRead.getBusinessData(businessId);
      if (businessData.isVerified) {
        const storedValue = Number(businessData.decryptedValue) || 0;
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        return storedValue;
      }
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      const encryptedValueHandle = await contractRead.getEncryptedValue(businessId);
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(businessId, abiEncodedClearValues, decryptionProof)
      );
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying..." });
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      await loadData();
      setTransactionStatus({ visible: true, status: "success", message: "Data decrypted!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      return Number(clearValue);
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        await loadData();
        return null;
      }
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    } finally { 
      setIsDecrypting(false); 
    }
  };

  const handleCellClick = (x: number, y: number) => {
    setNewNodeData(prev => ({ ...prev, x: x.toString(), y: y.toString() }));
  };

  const handleCheckAvailable = async () => {
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      const available = await contract.isAvailable();
      if (available) {
        setTransactionStatus({ visible: true, status: "success", message: "Contract is available" });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const renderStats = () => {
    const totalNodes = nodes.length;
    const verifiedNodes = nodes.filter(n => n.isVerified).length;
    const avgSignal = nodes.length > 0 
      ? nodes.reduce((sum, n) => sum + n.publicValue1, 0) / nodes.length 
      : 0;
    const coverageArea = coverageData.flat().filter(v => v > 0).length;
    return (
      <div className="stats-container">
        <div className="stat-card neon-blue">
          <h3>Total Nodes</h3>
          <div className="stat-value">{totalNodes}</div>
          <div className="stat-trend">FHE Encrypted</div>
        </div>
        <div className="stat-card neon-pink">
          <h3>Verified</h3>
          <div className="stat-value">{verifiedNodes}/{totalNodes}</div>
          <div className="stat-trend">On-chain</div>
        </div>
        <div className="stat-card neon-green">
          <h3>Avg Signal</h3>
          <div className="stat-value">{avgSignal.toFixed(1)}</div>
          <div className="stat-trend">FHE Protected</div>
        </div>
        <div className="stat-card neon-purple">
          <h3>Coverage Area</h3>
          <div className="stat-value">{coverageArea}</div>
          <div className="stat-trend">Grid Cells</div>
        </div>
      </div>
    );
  };

  const renderCharts = () => {
    return (
      <div className="charts-container">
        <div className="chart-panel">
          <h3>Revenue Heatmap</h3>
          <div className="chart-grid">
            {revenueData.map((row, x) => (
              row.map((value, y) => {
                const intensity = Math.min(100, value * 2);
                return (
                  <div 
                    key={`${x}-${y}`} 
                    className="chart-cell"
                    style={{ 
                      backgroundColor: `rgba(0, 255, 255, ${intensity/100})`,
                      boxShadow: intensity > 50 ? `0 0 10px rgba(0, 255, 255, ${intensity/100})` : 'none'
                    }}
                    onMouseEnter={() => setHoveredCell({x, y})}
                    onMouseLeave={() => setHoveredCell(null)}
                  />
                );
              })
            ))}
          </div>
        </div>
        <div className="chart-panel">
          <h3>Coverage Simulation</h3>
          <div className="chart-grid">
            {coverageData.map((row, x) => (
              row.map((value, y) => {
                const intensity = Math.min(100, value);
                return (
                  <div 
                    key={`${x}-${y}`} 
                    className="chart-cell"
                    style={{ 
                      backgroundColor: `rgba(255, 0, 255, ${intensity/100})`,
                      boxShadow: intensity > 50 ? `0 0 10px rgba(255, 0, 255, ${intensity/100})` : 'none'
                    }}
                    onMouseEnter={() => setHoveredCell({x, y})}
                    onMouseLeave={() => setHoveredCell(null)}
                  />
                );
              })
            ))}
          </div>
        </div>
      </div>
    );
  };

  if (loading) return (
    <div className="loading-screen">
      <div className="fhe-spinner"></div>
      <p>Loading DePIN Network...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <h1>DePIN Coverage FHE</h1>
        </div>
        <div className="header-actions">
          <button onClick={handleCheckAvailable} className="check-btn">Check Contract</button>
          <button 
            onClick={handleCreateClick} 
            className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
          >
            + Deploy Node
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      {!isConnected && (
        <div className="connection-banner">
          <div className="banner-content">
            <span className="banner-icon">🔐</span>
            <div className="banner-text">
              <strong>Connect Wallet</strong> to enable FHE operations
            </div>
            <button onClick={() => setShowConnectPrompt(false)} className="banner-close">×</button>
          </div>
        </div>
      )}
      {showConnectPrompt && (
        <div className="modal-overlay">
          <div className="connect-prompt-modal">
            <div className="modal-header">
              <h2>Connect Wallet</h2>
              <button onClick={() => setShowConnectPrompt(false)} className="close-modal">&times;</button>
            </div>
            <div className="modal-body">
              <div className="connect-icon">🔐</div>
              <h3>Wallet Required</h3>
              <p>Connect wallet to:</p>
              <div className="connect-steps">
                <div className="step">
                  <div className="step-number">1</div>
                  <div className="step-content">
                    <h4>Encrypt Data</h4>
                    <p>Encrypt node coordinates with FHE</p>
                  </div>
                </div>
                <div className="step">
                  <div className="step-number">2</div>
                  <div className="step-content">
                    <h4>Decrypt Data</h4>
                    <p>Verify encrypted data on-chain</p>
                  </div>
                </div>
              </div>
              <div className="wallet-connect-center">
                <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
              </div>
            </div>
            <div className="modal-footer">
              <button onClick={() => setShowConnectPrompt(false)} className="cancel-btn">Cancel</button>
            </div>
          </div>
        </div>
      )}
      <div className="main-content-container">
        <div className="left-panel">
          <div className="panel-section">
            <h2>Network Dashboard</h2>
            {renderStats()}
            {renderCharts()}
            {hoveredCell && (
              <div className="cell-info">
                <div>Position: ({hoveredCell.x}, {hoveredCell.y})</div>
                <div>Coverage: {coverageData[hoveredCell.x][hoveredCell.y].toFixed(1)}</div>
                <div>Revenue: {revenueData[hoveredCell.x][hoveredCell.y].toFixed(2)}</div>
              </div>
            )}
          </div>
          <div className="panel-section">
            <h2>Real-time Data</h2>
            <div className="data-board">
              <div className="data-item">
                <div className="data-label">Total Coverage</div>
                <div className="data-value">{coverageData.flat().filter(v => v > 0).length} cells</div>
              </div>
              <div className="data-item">
                <div className="data-label">Max Revenue</div>
                <div className="data-value">{Math.max(...revenueData.flat()).toFixed(2)}</div>
              </div>
              <div className="data-item">
                <div className="data-label">Active Nodes</div>
                <div className="data-value">{nodes.length}</div>
              </div>
            </div>
          </div>
        </div>
        <div className="right-panel">
          <div className="panel-section">
            <div className="section-header">
              <h2>Deployed Nodes</h2>
              <button onClick={loadData} className="refresh-btn" disabled={isRefreshing}>
                {isRefreshing ? "Refreshing..." : "Refresh"}
              </button>
            </div>
            {!isConnected && (
              <div className="view-only-notice">
                <div className="notice-icon">👀</div>
                <div className="notice-content">
                  <h4>View Only</h4>
                  <p>Connect wallet to deploy nodes and decrypt data</p>
                </div>
              </div>
            )}
            <div className="nodes-list">
              {nodes.length === 0 ? (
                <div className="no-nodes">
                  <p>No nodes deployed</p>
                  <button 
                    className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
                    onClick={handleCreateClick}
                  >
                    {!isConnected ? "Connect Wallet" : "Deploy First Node"}
                  </button>
                </div>
              ) : nodes.map((node, index) => (
                <div 
                  className={`node-item ${selectedNode?.id === node.id ? "selected" : ""} ${node.isVerified ? "verified" : ""}`} 
                  key={index}
                  onClick={() => setSelectedNode(node)}
                >
                  <div className="node-title">{node.name}</div>
                  <div className="node-meta">
                    <span>Position: ({node.xCoord}, {node.yCoord})</span>
                    <span>{new Date(node.timestamp * 1000).toLocaleDateString()}</span>
                  </div>
                  <div className="node-status">
                    {node.isVerified ? "✅ Verified" : "🔓 Encrypted"}
                    {node.isVerified && node.decryptedValue && (
                      <span className="verified-signal">Signal: {node.decryptedValue}</span>
                    )}
                  </div>
                  <div className="node-creator">By: {node.creator.substring(0, 6)}...{node.creator.substring(38)}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      {showCreateModal && (
        <ModalCreateNode 
          onSubmit={createNode} 
          onClose={() => setShowCreateModal(false)} 
          creating={creatingNode} 
          nodeData={newNodeData} 
          setNodeData={setNewNodeData}
          isEncrypting={isEncrypting}
          handleCellClick={handleCellClick}
        />
      )}
      {selectedNode && (
        <NodeDetailModal 
          node={selectedNode} 
          onClose={() => { 
            setSelectedNode(null); 
            setDecryptedData({ x: null, y: null, signal: null }); 
          }} 
          decryptedData={decryptedData} 
          setDecryptedData={setDecryptedData} 
          isDecrypting={isDecrypting || fheIsDecrypting} 
          decryptData={() => handleDecryptClick(selectedNode.id)}
          isConnected={isConnected}
          isFhevmInitialized={isInitialized && !fhevmInitializing}
        />
      )}
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="fhe-spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

const ModalCreateNode: React.FC<{
  onSubmit: () => void; 
  onClose: () => void; 
  creating: boolean;
  nodeData: any;
  setNodeData: (data: any) => void;
  isEncrypting: boolean;
  handleCellClick: (x: number, y: number) => void;
}> = ({ onSubmit, onClose, creating, nodeData, setNodeData, isEncrypting, handleCellClick }) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    if (name === 'x' || name === 'y' || name === 'signal') {
      const intValue = value.replace(/[^\d]/g, '');
      setNodeData({ ...nodeData, [name]: intValue });
    } else {
      setNodeData({ ...nodeData, [name]: value });
    }
  };

  return (
    <div className="modal-overlay">
      <div className="create-node-modal">
        <div className="modal-header">
          <h2>Deploy Node</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        <div className="modal-body">
          <div className="fhe-notice">
            <strong>FHE 🔐 Encryption</strong>
            <p>Signal strength encrypted with FHE</p>
          </div>
          <div className="form-group">
            <label>Node Name *</label>
            <input 
              type="text" 
              name="name" 
              value={nodeData.name} 
              onChange={handleChange} 
              placeholder="Enter node name" 
            />
          </div>
          <div className="form-group">
            <label>X Coordinate (0-19) *</label>
            <input 
              type="number" 
              name="x" 
              value={nodeData.x} 
              onChange={handleChange} 
              placeholder="0-19" 
              min="0"
              max="19"
            />
          </div>
          <div className="form-group">
            <label>Y Coordinate (0-19) *</label>
            <input 
              type="number" 
              name="y" 
              value={nodeData.y} 
              onChange={handleChange} 
              placeholder="0-19" 
              min="0"
              max="19"
            />
          </div>
          <div className="form-group">
            <label>Signal Strength (Integer) *</label>
            <input 
              type="number" 
              name="signal" 
              value={nodeData.signal} 
              onChange={handleChange} 
              placeholder="Enter signal" 
              step="1"
              min="0"
            />
            <div className="data-type-label">FHE Encrypted</div>
          </div>
          <div className="grid-preview">
            <div className="grid-label">Click to select position:</div>
            <div className="grid">
              {Array(20).fill(0).map((_, x) => (
                Array(20).fill(0).map((_, y) => (
                  <div 
                    key={`${x}-${y}`}
                    className={`grid-cell ${parseInt(nodeData.x) === x && parseInt(nodeData.y) === y ? 'selected' : ''}`}
                    onClick={() => handleCellClick(x, y)}
                  />
                ))
              ))}
            </div>
          </div>
        </div>
        <div className="modal-footer">
          <button onClick={onClose} className="cancel-btn">Cancel</button>
          <button 
            onClick={onSubmit} 
            disabled={creating || isEncrypting || !nodeData.name || !nodeData.x || !nodeData.y || !nodeData.signal} 
            className="submit-btn"
          >
            {creating || isEncrypting ? "Encrypting..." : "Deploy Node"}
          </button>
        </div>
      </div>
    </div>
  );
};

const NodeDetailModal: React.FC<{
  node: NodeData;
  onClose: () => void;
  decryptedData: { x: number | null; y: number | null; signal: number | null };
  setDecryptedData: (value: { x: number | null; y: number | null; signal: number | null }) => void;
  isDecrypting: boolean;
  decryptData: () => Promise<number | null>;
  isConnected: boolean;
  isFhevmInitialized: boolean;
}> = ({ node, onClose, decryptedData, setDecryptedData, isDecrypting, decryptData, isConnected, isFhevmInitialized }) => {
  const handleDecrypt = async () => {
    if (!isConnected) return;
    if (!isFhevmInitialized) return;
    if (decryptedData.signal !== null) { 
      setDecryptedData({ x: null, y: null, signal: null }); 
      return; 
    }
    const decrypted = await decryptData();
    if (decrypted !== null) {
      setDecryptedData({ x: node.xCoord, y: node.yCoord, signal: decrypted });
    }
  };

  return (
    <div className="modal-overlay">
      <div className="node-detail-modal">
        <div className="modal-header">
          <h2>Node Details</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        <div className="modal-body">
          <div className="node-info">
            <div className="info-item">
              <span>Node Name:</span>
              <strong>{node.name}</strong>
            </div>
            <div className="info-item">
              <span>Position:</span>
              <strong>({node.xCoord}, {node.yCoord})</strong>
            </div>
            <div className="info-item">
              <span>Creator:</span>
              <strong>{node.creator.substring(0, 6)}...{node.creator.substring(38)}</strong>
            </div>
            <div className="info-item">
              <span>Deployed:</span>
              <strong>{new Date(node.timestamp * 1000).toLocaleDateString()}</strong>
            </div>
          </div>
          <div className="data-section">
            <h3>Encrypted Signal Data</h3>
            <div className="data-row">
              <div className="data-label">Signal Strength:</div>
              <div className="data-value">
                {node.isVerified && node.decryptedValue ? 
                  `${node.decryptedValue} (Verified)` : 
                  decryptedData.signal !== null ? 
                  `${decryptedData.signal} (Decrypted)` : 
                  "🔒 Encrypted"
                }
              </div>
              {!isConnected ? (
                <button className="decrypt-btn disabled" title="Connect wallet to decrypt">🔐 Connect to Decrypt</button>
              ) : !isFhevmInitialized ? (
                <button className="decrypt-btn disabled" title="FHEVM initializing">⏳ Initializing</button>
              ) : (
                <button 
                  className={`decrypt-btn ${(node.isVerified || decryptedData.signal !== null) ? 'decrypted' : ''}`}
                  onClick={handleDecrypt} 
                  disabled={isDecrypting}
                >
                  {isDecrypting ? "🔓 Verifying..." : node.isVerified ? "✅ Verified" : decryptedData.signal !== null ? "🔄 Re-verify" : "🔓 Verify"}
                </button>
              )}
            </div>
            <div className="fhe-info">
              <div className="fhe-icon">🔐</div>
              <div>
                <strong>FHE 🔐 Encryption</strong>
                <p>Signal strength encrypted on-chain. Verify to decrypt offline and submit proof.</p>
              </div>
            </div>
          </div>
        </div>
        <div className="modal-footer">
          <button onClick={onClose} className="close-btn">Close</button>
          {!node.isVerified && isConnected && isFhevmInitialized && (
            <button onClick={handleDecrypt} disabled={isDecrypting} className="verify-btn">
              {isDecrypting ? "Verifying..." : "Verify on-chain"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default App;